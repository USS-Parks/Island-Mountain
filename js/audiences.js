/* Controls for the Broadwing audience pages. The site script handles the navbar. */
(() => {
  'use strict'
  const $ = selector => document.querySelector(selector)
  const all = selector => Array.from(document.querySelectorAll(selector))
  const clinic = $('[data-widget="clinic"]')
  if (clinic) {
    const times = all('[data-widget="clinic"] .work button')
    times.forEach((button,index) => button.addEventListener('click', () => {
      clinic.classList.toggle('alt',index === 0)
      times.forEach(item => item.setAttribute('aria-pressed',String(item === button)))
      clinic.querySelector('output').value = index === 0 ? 'Current' : 'Stale'
    }))
  }
  const dialog = $('dialog.magnify')
  if (!dialog) return
  const frame=$('.glass'),pic=$('.glass img'),zoom=$('.sizer')
  let current=null
  function scale(on,r){
    dialog.classList.toggle('large',on)
    zoom.setAttribute('aria-label',on?'Show entire image':'Zoom in')
    if(!on){pic.style.width='';frame.scrollTo(0,0);return}
    const sw=current.naturalWidth,sh=current.naturalHeight
    const [x,y,w,h]=r||[.22,.2,.56,.6]
    const z=r?Math.min(frame.clientWidth/(w*sw),frame.clientHeight/(h*sh)):Math.max((frame.clientWidth*1.7)/sw,(frame.clientHeight*.89)/sh,.9)
    const ratio=Math.max(z,Math.min(.83,((frame.clientWidth/sw)*2.25)))
    pic.style.width=(sw*ratio)+'px'
    frame.scrollTo((x+w/2)*sw*ratio-frame.clientWidth/2,(y+h/2)*sh*ratio-frame.clientHeight/2)
  }
  all('[data-picture]').forEach(btn=>btn.onclick=async()=>{
    current=document.getElementById(btn.dataset.picture)
    $('#modal_title').textContent=current.alt
    pic.alt=current.alt;pic.src=current.src
    dialog.showModal()
    await pic.decode().catch(()=>{})
    if(dialog.open)scale(!!btn.dataset.focus,btn.dataset.focus?.split(',').map(Number))
  })
  zoom.onclick=()=>scale(!dialog.classList.contains('large'))
  pic.onclick=e=>{
    if(dialog.classList.contains('large'))return scale(false)
    const k=Math.min(frame.clientWidth/pic.naturalWidth,frame.clientHeight/pic.naturalHeight)
    const x=(e.offsetX-frame.clientWidth*.5)/(k*pic.naturalWidth)+.5,y=(e.offsetY-frame.clientHeight*.5)/(k*pic.naturalHeight)+.5
    scale(true)
    frame.scrollTo(x*pic.clientWidth-frame.clientWidth/2,y*pic.clientHeight-frame.clientHeight/2)
  }
  $('.dismiss').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  dialog.onclose=()=>scale(false)
})()
