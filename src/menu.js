// Menu navigation only. Simulation, audio and Guide remain owned by their modules.
export function menuPages(root=document.querySelector('#title')){
  const card=root.querySelector('.menu-pages'), pages=[...card.querySelectorAll('.menu-page')];
  function show(name='home'){
    const page=pages.find(p=>p.dataset.page===name)||pages[0];
    for(const p of pages)p.hidden=p!==page;
    card.dataset.page=page.dataset.page;card.scrollTop=0;
  }
  root.querySelector('#setup-open').onclick=()=>show('setup');
  root.querySelector('#settings-open').onclick=()=>show('settings');
  for(const b of root.querySelectorAll('[data-menu-home]'))b.onclick=()=>show();
  return { show, get page(){return card.dataset.page;} };
}
