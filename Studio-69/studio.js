// The embedded renderer owns the Three.js scene and the original-resolution image viewer.
function startStudio(createRenderer, createPhotos) {
  const $ = id => document.getElementById(id)
  const catalog = JSON.parse($('catalog').textContent)
  const categories = [...new Set(catalog.map(item => item.cat))]
  const mobile = matchMedia('(max-width:940px)')
  const body = document.body
  const canvas = $('view')
  const search = $('find')
  const filter = $('filter')
  const list = $('list')
  const status = $('status')
  const download = $('download')
  const pressed = (button, value) => button.setAttribute('aria-pressed', value)
  const details = (facts, hint, tip) => {
    $('facts').textContent = facts
    $('hint').textContent = hint
    $('tip').textContent = tip
  }
  function report(message, error) {
    status.hidden = false
    status.textContent = message
    console.warn(message, error?.message)
  }

  let current, renderer, timer, repeatTimer
  let results = catalog
  let photo = false
  let revision = 0
  const photos = createPhotos(() => current, report, details)
  const layout = () => photo ? photos.layout() : renderer?.fit()
  const reveal = (block = 'nearest') => list.querySelector('[aria-current]')?.scrollIntoView({block})

  function drawer(open) {
    const restoreFocus = !open && $('drawer').contains(document.activeElement)
    body.classList.toggle('open', mobile.matches && open)
    $('stage').inert = mobile.matches && open
    body.classList.toggle('closed', !mobile.matches && !open)
    $('mask').hidden = !(mobile.matches && open)
    $('menuBtn').setAttribute('aria-expanded', open)
    if (open) reveal()
    if (mobile.matches && open) $('close').focus({preventScroll: true})
    if (restoreFocus) $('menuBtn').focus({preventScroll: true})
    requestAnimationFrame(layout)
  }

  function updateSelection() {
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    if (current) list.querySelector('[data-id="' + current.id + '"]')?.setAttribute('aria-current', 'true')
    $('counter').value = (results.indexOf(current) + 1) + ' / ' + results.length
    $('prev').disabled = $('next').disabled = results.length < 2
  }

  // Reuse thumbnail nodes between searches to avoid decoding the same previews on every key.
  const entries = new Map()
  for (const item of catalog) {
    const button = document.createElement('button')
    const image = document.createElement('img')
    const name = document.createElement('b')
    const number = document.createElement('span')
    button.className = 'entry'
    button.dataset.id = item.id
    button.title = name.textContent = item.name
    number.textContent = item.id
    image.alt = ''
    image.decoding = 'async'
    image.loading = 'lazy'
    image.src = item.thumb
    button.append(image, name, number)
    button.onclick = () => {
      if (mobile.matches) drawer(false)
      select(item)
    }
    entries.set(item, button)
  }

  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[\s._\-–—]/g, '')
  const terms = new Map(catalog.map(item => [item, [item.id, normalize(item.name), normalize(item.cat)]]))
  function filterList(autoSelect = true) {
    clearTimeout(timer)
    const query = normalize(search.value)
    results = catalog.filter(item => (!filter.value || item.cat === filter.value)
      && terms.get(item).some(term => term.includes(query)))
    const exact = results.find(item => item.id === query || terms.get(item)[1] === query)
    const fragment = document.createDocumentFragment()
    for (const category of categories) {
      const group = results.filter(item => item.cat === category)
      if (!group.length) continue
      const heading = document.createElement('h2')
      const count = document.createElement('span')
      heading.textContent = category
      count.textContent = group.length
      heading.append(count)
      fragment.append(heading, ...group.map(item => entries.get(item)))
    }
    if (!results.length) {
      const empty = document.createElement('p')
      empty.className = 'empty'
      empty.textContent = '没有匹配项，请换个名称或分类。'
      fragment.append(empty)
    }
    list.replaceChildren(fragment)
    $('total').textContent = results.length + ' 款'
    updateSelection()
    list.scrollTop = 0
    const target = exact || (results.includes(current) ? current : results[0])
    if (autoSelect && target && target !== current) {
      timer = setTimeout(() => select(target), 150)
    } else if (target === current) reveal()
    return exact || results[0]
  }

  function step(direction, repeat = false) {
    if (!results.length) return
    const index = results.indexOf(current)
    const next = index < 0 ? 0 : (index + direction + results.length) % results.length
    select(results[next], photo, repeat)
  }
  function panel(open) {
    $('lightPanel').hidden = !open
    $('lighting').setAttribute('aria-expanded', open)
  }
  function route() {
    const match = /^#(\d{2})(\/8k)?$/i.exec(location.hash)
    const item = catalog.find(entry => entry.id === match?.[1])
    if (item) return {item, still: !!match[2]}
    return {item: catalog.find(entry => entry.id === '25') || catalog[0], still: false}
  }
  let pendingRoute = false
  function openLink() {
    if (dialog.open) {
      pendingRoute = true
      return
    }
    pendingRoute = false
    const {item, still} = route()
    if (!results.includes(item)) {
      search.value = filter.value = ''
      filterList(false)
    }
    select(item, still)
  }

  function select(item, still = photo, repeat = false) {
    if (!item) return
    clearTimeout(timer)
    clearTimeout(repeatTimer)
    const token = ++revision
    renderer?.cancel()
    panel(false)
    $('swatch').hidden = true
    current = item
    photo = !!(still && item.photo)
    document.title = item.name + ' · 外观模型库'
    updateSelection()
    reveal(token === 1 ? 'center' : 'nearest')
    $('style').hidden = !item.concept
    $('stamp').textContent = '№ ' + item.id
    $('category').textContent = item.cat
    $('title').textContent = item.name
    $('modes').hidden = !item.photo
    body.classList.toggle('image', photo)
    $('scene').hidden = $('meshBar').hidden = photo
    $('photoBar').hidden = !photo
    download.disabled = true
    download.title = photo ? '在新标签页打开 8K 原图' : '保存 GLB 模型'
    download.setAttribute('aria-label', download.title)
    download.querySelector('span').textContent = photo ? '打开原图' : '保存 GLB'
    download.querySelector('use').setAttribute('href', photo ? '#icon-open' : '#icon-downfile')
    pressed($('stillMode'), photo)
    pressed($('meshMode'), !photo)
    canvas.dataset.ready = $('photo').dataset.ready = ''
    details('', '', '')
    canvas.style.visibility = 'hidden'
    photos.close()
    status.hidden = false
    status.textContent = '载入 ' + item.name + '…'
    if (!photo) {
      const preview = new Image()
      preview.src = item.thumb
      preview.alt = ''
      status.prepend(preview)
    }
    // Keep the label responsive while the arrow key is held down.
    if (repeat) repeatTimer = setTimeout(() => show(item, token), 95)
    else show(item, token)
  }

  async function show(item, token) {
    if (token !== revision) return
    try {
      history.replaceState(null, '', '#' + item.id + (photo ? '/8k' : ''))
    } catch { /* Some file viewers disallow history changes. */ }
    if (photo) return photos.open(false)
    try {
      renderer ??= createRenderer(() => !photo)
      if (!await renderer.change(item) || token !== revision) return
      details(item.tris.toLocaleString('en-US') + ' 个三角面　' + item.finishes + ' 种材质　'
        + (item.bytes / 1e6).toFixed(2) + ' MB', '拖动旋转，双击表面放大', '滚轮缩放　右键平移　← → 切换')
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      if (token !== revision) return
      status.hidden = true
      canvas.style.visibility = ''
      canvas.dataset.ready = item.id
      canvas.setAttribute('aria-label', item.name + ' 三维模型。拖动旋转，双击表面查看细节')
      download.disabled = false
      renderer.fit()
      renderer.draw()
    } catch (error) {
      if (token !== revision) return
      report('三维视图不可用。请检查 data 目录和 WebGL 2，点“三维模型”重试，也可切到 8K 静帧。', error)
    }
  }

  function save(blob, file) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = file
    body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 20000)
  }
  download.onclick = async () => {
    if (photo) {
      if (photos.link()) window.open(photos.link(), '_blank', 'noopener')
      return
    }
    const item = current
    try {
      save(await exportGLB(item), item.file)
    } catch (error) {
      if (item === current && !photo) report('导出失败，请检查 data 目录。', error)
    }
  }

  const dialog = $('cameraDialog')
  dialog.onclose = () => { if (pendingRoute) openLink() }
  let capturing = false, cancelled = false
  $('cameraTop').onclick = $('camera').onclick = () => {
    panel(false)
    if (!renderer || !canvas.dataset.ready) return
    clearTimeout(timer)
    $('shotStatus').textContent = ''
    if (renderer.weak) dialog.querySelector('[value="3840"]').checked = true
    dialog.showModal()
  }
  $('shotCancel').onclick = () => {
    if (!capturing) return dialog.close()
    cancelled = true
    $('shotStatus').textContent = '正在取消…'
  }
  dialog.oncancel = event => {
    event.preventDefault()
    $('shotCancel').click()
  }
  $('shotSave').onclick = async () => {
    if (capturing || !renderer || !current || canvas.dataset.ready !== current.id) return
    capturing = $('shotSave').disabled = true
    cancelled = false
    const size = Number(dialog.querySelector('input:checked').value)
    const item = current
    try {
      const image = await renderer.capture(size, progress => {
        $('shotStatus').textContent = progress === 1 ? '正在保存…' : '正在渲染 ' + Math.round(progress * 100) + '%'
      }, () => cancelled)
      if (image && !cancelled) save(image, item.file.replace('.glb', size === 7680 ? '-8K.jpg' : '-4K.jpg'))
      dialog.close()
    } catch (error) {
      $('shotStatus').textContent = '无法保存。请关闭其他占用显存的页面，或选择 4K 重试。'
      console.warn(error.message)
    } finally {
      capturing = $('shotSave').disabled = false
    }
  }

  for (const category of categories) filter.add(new Option(category, category))
  let composing = false
  search.oncompositionstart = () => { composing = true }
  search.oncompositionend = () => { composing = false; filterList() }
  search.oninput = event => { if (!composing && !event.isComposing) filterList() }
  filter.onchange = () => filterList()
  $('menuBtn').onclick = () => drawer($('menuBtn').getAttribute('aria-expanded') !== 'true')
  $('mask').onclick = $('close').onclick = () => {
    drawer(false)
    $('menuBtn').focus()
  }
  $('prev').onclick = () => step(-1)
  $('next').onclick = () => step(1)
  $('meshMode').onclick = () => { if (photo || !canvas.dataset.ready) select(current, false) }
  $('stillMode').onclick = () => { if (!photo || !$('photo').dataset.ready) select(current, true) }
  $('lighting').onclick = () => panel($('lightPanel').hidden)
  $('lightClose').onclick = () => panel(false)
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('#lightPanel,#lighting')) panel(false)
  })
  $('theme').onclick = () => pressed($('theme'), body.classList.toggle('day'))
  $('full').hidden = !document.fullscreenEnabled
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch (error) { console.warn(error.message) }
  }
  $('singleInfo').hidden = catalog.length !== 1
  $('singleInfo').onclick = $('about').onclick = () => $('credit').showModal()
  document.addEventListener('keydown', event => {
    if ($('credit').open || dialog.open || composing || event.isComposing || event.keyCode === 229) return
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const key = event.key
    if (key === 'Escape') {
      panel(false)
      if (body.classList.contains('open')) {
        event.preventDefault()
        $('close').click()
      }
      return
    }
    if (event.target === search && key === 'Enter') {
      event.preventDefault()
      const item = filterList(false)
      if (item) {
        select(item)
        if (mobile.matches) drawer(false)
        $('menuBtn').focus()
      }
      return
    }
    if (event.target.matches('input,select,textarea')) return
    if (key === '/' && catalog.length > 1) {
      event.preventDefault()
      drawer(true)
      search.select()
      search.focus()
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault()
      step(key === 'ArrowLeft' ? -1 : 1, event.repeat)
    }
    if (key === '0') $(photo ? 'fit' : 'reset').click()
  })
  window.addEventListener('resize', layout)
  window.addEventListener('hashchange', openLink)
  new ResizeObserver(layout).observe($('stage'))
  mobile.addEventListener('change', () => drawer(!mobile.matches))
  for (const icon of document.querySelectorAll('i[data-icon]')) {
    icon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><use href="#icon-' + icon.dataset.icon + '"/></svg>'
  }
  if (catalog.length === 1) body.classList.add('single')
  filterList(false)
  drawer(!mobile.matches)
  openLink()
}
