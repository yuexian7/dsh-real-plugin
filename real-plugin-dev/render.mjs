/**
 * A minimal React-shaped renderer for the client half.
 *
 * There is no DOM and no React package here: the plugin's factory is evaluated
 * in a sandbox, `createElement` becomes plain objects, and a component node is
 * invoked by the walker itself. State lives in an array keyed by the component's
 * path in the tree, so a click changes what the next pass draws. That is enough
 * to catch the failures a syntax check cannot: an exception inside a row
 * component given a real payload, an identifier that only exists at render time,
 * or a branch that never reaches the loaded data. It proves wiring and data
 * flow, not pixels.
 */
export function makeRenderer({ onFetchError } = {}) {
  const components = new Map()
  const effects = []
  const errors = []
  let dirty = false

  const store = { current: null }

  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: Symbol('Fragment'),
    useState(initial) {
      const component = store.current
      const index = component.cursor++
      if (component.slots.length <= index) {
        component.slots[index] = typeof initial === 'function' ? initial() : initial
      }
      return [component.slots[index], (next) => {
        const value = typeof next === 'function' ? next(component.slots[index]) : next
        if (value !== component.slots[index]) { component.slots[index] = value; dirty = true }
      }]
    },
    useRef(initial) {
      const component = store.current
      const index = component.cursor++
      if (component.slots.length <= index) component.slots[index] = { current: initial }
      return component.slots[index]
    },
    useEffect(fn, deps) {
      // Deps are compared like React's, so an effect that starts a fetch runs
      // once and does not restart on every pass — otherwise the newest request
      // always supersedes the one that would have painted.
      const component = store.current
      const index = component.cursor++
      const previous = component.deps?.[index]
      const changed = previous === undefined
        || previous.length !== (deps ?? []).length
        || (deps ?? []).some((dep, at) => dep !== previous[at])
      if (component.deps === undefined) component.deps = []
      component.deps[index] = deps ? [...deps] : undefined
      if (changed) effects.push({ component, fn })
    },
    useCallback(fn, deps) {
      // React hands back the same function while the deps hold; without that,
      // every pass would see a new `load` and restart its effect.
      const component = store.current
      const index = component.cursor++
      const previous = component.callbacks?.[index]
      const same = previous !== undefined
        && previous.deps.length === (deps ?? []).length
        && previous.deps.every((dep, at) => dep === (deps ?? [])[at])
      if (component.callbacks === undefined) component.callbacks = []
      if (same) return previous.fn
      component.callbacks[index] = { fn, deps: deps ? [...deps] : [] }
      return fn
    },
    useMemo(fn) { return fn() },
  }

  const settle = async () => { for (let i = 0; i < 24; i += 1) await Promise.resolve() }

  function walk(node, path) {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (node.walked === true) return node
    if (Array.isArray(node)) return node.map((child, index) => walk(child, `${path}[${index}]`))
    if (typeof node !== 'object') return node
    if (typeof node.type !== 'function') {
      const children = (node.children ?? []).map((child, index) => walk(child, `${path}@${index}`))
      return { type: node.type, props: node.props, children }
    }
    const name = node.type.name || 'anonymous'
    const componentPath = `${path}>${name}`
    const children = (node.children ?? []).map((child, index) => walk(child, `${componentPath}@${index}`))
    const props = { ...node.props }
    if (children.length === 1) props.children = children[0]
    else if (children.length > 1) props.children = children
    let component = components.get(componentPath)
    if (component === undefined) { component = { path: componentPath, slots: [], deps: [], callbacks: [], cursor: 0 }; components.set(componentPath, component) }
    component.cursor = 0
    const previous = store.current
    store.current = component
    let rendered = null
    try {
      rendered = node.type(props)
    } catch (error) {
      if (process.env.RP_DEBUG) console.log(`THROW in ${name}:\n${error?.stack?.split('\n').slice(0, 4).join('\n')}`)
      errors.push(`${name}: ${error?.message ?? error}`)
    } finally {
      store.current = previous
    }
    const walked = walk(rendered, componentPath)
    // Keep the component as a node in the tree, so a test can count what a
    // specific component drew rather than only the host elements underneath.
    // `walked` marks it as already expanded: a component that renders
    // `props.children` would otherwise invoke this same node a second time
    // with the wrapper's own empty props.
    return { walked: true, type: node.type, name, props: {}, children: Array.isArray(walked) ? walked : [walked] }
  }

  return {
    react,
    errors,
    /** Render, run effects, let promises land, re-render while state is dirty. */
    async render(component, props, interact) {
      components.clear()
      const pass = async () => {
        let tree = null
        for (let round = 0; round < 12; round += 1) {
          dirty = false
          errors.length = 0
          tree = walk({ type: component, props, children: [] }, '#')
          const queue = [...effects]
          effects.length = 0
          for (const { fn } of queue) {
            try {
              const off = fn()
              if (typeof off === 'function') off()
            } catch (error) {
              errors.push(`effect: ${error?.message ?? error}`)
              onFetchError?.(error)
            }
          }
          await settle()
          if (!dirty) break
        }
        if (errors.length > 0) throw new Error(errors.join(' | '))
        return tree
      }
      const settled = await pass()
      if (interact === undefined) return settled
      // Interact with what the loaded data actually drew, then render again.
      // A step may be an array: each step runs against the tree the previous
      // step's state change produced, which is how a second-level control
      // (the back button on a page the first click opened) becomes reachable.
      const steps = Array.isArray(interact) ? interact : [interact]
      let tree = settled
      for (const step of steps) {
        await step(tree)
        tree = await pass()
      }
      return tree
    },
  }
}

/** Count the component types and element tags a tree drew. */
export function census(node, seen = {}) {
  if (node === null || node === undefined || typeof node !== 'object') return seen
  if (Array.isArray(node)) { for (const child of node) census(child, seen); return seen }
  const name = typeof node.type === 'function' ? (node.type.name || 'anonymous') : String(node.type)
  seen[name] = (seen[name] ?? 0) + 1
  for (const child of node.children ?? []) census(child, seen)
  return seen
}

/** Everything an element shows: strings, arrays, nested elements. */
function text(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  if (typeof node === 'object') {
    const own = (node.children ?? []).map(text).join('')
    return own === '' && node.props?.children !== undefined ? text(node.props.children) : own
  }
  return ''
}

/** Find clickable elements by the text they show, so a test can press them. */
export function findByText(node, wanted, found = []) {
  if (node === null || node === undefined || typeof node !== 'object') return found
  if (Array.isArray(node)) { for (const child of node) findByText(child, wanted, found); return found }
  const label = text(node)
  if (typeof node.props?.onClick === 'function' && label.includes(wanted)) found.push(node)
  for (const child of node.children ?? []) findByText(child, wanted, found)
  return found
}
