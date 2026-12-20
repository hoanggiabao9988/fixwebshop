import {renderHomeCards} from './home-cards.js';
export function renderStorefrontLayout(root,blocks,products,helpers){
  const banner=document.querySelector('#homeBanner');
  banner.hidden=true;
  document.querySelector('#defaultHeading').hidden=true;
  root.className='layout-canvas';
  root.innerHTML='';
  for(const block of blocks){
    const section=document.createElement('section');
    section.className='layout-section';
    if(block.type==='banner'){
      const clone=banner.cloneNode(true);
      clone.removeAttribute('id');clone.hidden=false;
      section.append(clone);
    }else{
      if(block.title){const title=document.createElement('h2');title.textContent=block.title;section.append(title);}
      const content=document.createElement('div');
      content.className=block.type==='row'?'layout-row':'layout-grid';
      content.style.setProperty('--columns',String(block.columns||2));
      for(const item of block.items||[]){
        const slot=document.createElement('div');slot.className='layout-slot';
        if(item.type==='product'){
          const product=products.find(p=>p.id===item.productId);
          if(!product)continue;
          renderHomeCards(slot,[product],helpers);
        }else if(item.type==='image'){
          const image=document.createElement('img');image.src=item.src;image.alt=item.alt||'';image.loading='lazy';
          if(item.href){const link=document.createElement('a');link.href=item.href;link.append(image);slot.append(link);}
          else slot.append(image);
          slot.classList.add('layout-image');
        }
        content.append(slot);
      }
      section.append(content);
      if(block.type==='row'&&block.autoScroll)enableRowMotion(content);
    }
    root.append(section);
  }
  // Sản phẩm đang bán nhưng chưa được đặt vào bố cục nào (ví dụ vừa thêm trong admin) vẫn phải hiện ở trang chủ.
  const placed=new Set(blocks.flatMap(b=>(b.items||[]).filter(i=>i.type==='product').map(i=>i.productId)));
  const missing=products.filter(p=>!placed.has(p.id));
  if(missing.length){
    const section=document.createElement('section');section.className='layout-section';
    const title=document.createElement('h2');title.textContent='Sản phẩm mới';section.append(title);
    const content=document.createElement('div');content.className='layout-grid';content.style.setProperty('--columns','3');
    renderHomeCards(content,missing,helpers);
    section.append(content);root.append(section);
  }
}
function enableRowMotion(row){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  row.classList.add('layout-row-auto');
  let visible=false,paused=false,position=0,last=0,frame=0,wait=0;
  function tick(now){
    if(!visible||paused||reduced.matches||document.hidden){frame=0;last=0;return;}
    const max=row.scrollWidth-row.clientWidth;
    if(max>0){
      if(wait>now){last=now;frame=requestAnimationFrame(tick);return;}
      if(wait){position=0;row.scrollLeft=0;wait=0;last=now;}
      if(!last)last=now;
      position+=Math.min(50,now-last)*.035;
      if(position>=max){position=max;wait=now+1200;}
      row.scrollLeft=position;last=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function resume(){if(!frame&&visible&&!paused&&!reduced.matches&&!document.hidden)frame=requestAnimationFrame(tick);}
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume();});
  observer.observe(row);
  row.addEventListener('pointerenter',()=>{paused=true;});
  row.addEventListener('pointerleave',()=>{paused=false;position=row.scrollLeft;resume();});
  row.addEventListener('focusin',()=>{paused=true;});
  row.addEventListener('focusout',e=>{if(!row.contains(e.relatedTarget)){paused=false;position=row.scrollLeft;resume();}});
  row.addEventListener('touchstart',()=>{paused=true;},{passive:true});
  row.addEventListener('touchend',()=>{paused=false;position=row.scrollLeft;resume();},{passive:true});
  document.addEventListener('visibilitychange',resume);
  reduced.addEventListener('change',resume);
}
