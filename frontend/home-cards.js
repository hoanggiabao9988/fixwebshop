const colors = {
  'đen':'#292929','trắng':'#fafafa','nâu':'#795548','đỏ':'#df2948',
  'hồng':'#f4cbd6','xanh':'#508d80','xanh dương':'#477da3','xanh lá':'#508d80',
  'xanh ngọc':'#63b9a7','xám':'#969a9e','ghi':'#969a9e','bạc':'#c2c6ca',
  'vàng':'#e6c36a','be':'#e4d3ba','kem':'#f0dfc7','tím':'#a388c2'
};
function swatchColor(name) {
  const key=name.toLocaleLowerCase('vi');
  return colors[key] || Object.entries(colors).sort((a,b)=>b[0].length-a[0].length).find(([k])=>key.includes(k))?.[1] || '#c4c4c4';
}
export function renderHomeCards(root, products, {esc,money,img}) {
  root.innerHTML=products.map((p,i)=>{
    const variants=p.variants||[], pictures=[...new Set([...(p.images||[]),...variants.map(v=>v.image)].filter(Boolean))];
    if(!pictures.length)pictures.push(img(p));
    const shades=[...new Set(variants.map(v=>v.color).filter(Boolean))];
    const sizes=[...new Set(variants.map(v=>v.size).filter(Boolean))];
    return `<article class="shop-card" data-card="${i}">
      <div class="shop-card-media">
        <a class="shop-card-picture" href="/product/${encodeURIComponent(p.slug)}"><div class="shop-card-track">${pictures.map((src,n)=>`<img src="${esc(src)}" alt="${esc(p.name)} · Ảnh ${n+1}" loading="lazy">`).join('')}</div></a>
        ${p.discountPercent? `<span class="badge">-${p.discountPercent}%</span>`:''}
        ${pictures.length>1?`<button type="button" class="slide-prev" aria-label="Ảnh trước">‹</button><button type="button" class="slide-next" aria-label="Ảnh tiếp theo">›</button><span class="slide-count"></span>`:''}
      </div>
      <div class="shop-card-body">
        ${shades.length?`<div class="card-colors" aria-label="Màu sắc">${shades.map((c,n)=>`<button type="button" class="card-color" data-color="${n}" title="${esc(c)}" aria-label="${esc(c)}" aria-pressed="false"><span style="background-color:${swatchColor(c)}"></span></button>`).join('')}</div>`:''}
        <a class="shop-card-name" href="/product/${encodeURIComponent(p.slug)}">${esc(p.name)}</a>
        <div class="card-prices"><b>${money(p.salePrice)}</b>${p.discountPercent?`<del>${money(p.originalPrice)}</del>`:''}</div>
        ${sizes.length?`<label class="card-size">Size <select aria-label="Chọn size cho ${esc(p.name)}"><option value="">Chọn size</option>${sizes.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select></label>`:''}
      </div>
    </article>`;
  }).join('') || '<p class="empty">Chưa có sản phẩm phù hợp.</p>';
  root.querySelectorAll('[data-card]').forEach(card=>{
    const p=products[Number(card.dataset.card)], variants=p.variants||[];
    const pictures=[...new Set([...(p.images||[]),...variants.map(v=>v.image)].filter(Boolean))];
    if(!pictures.length)pictures.push(img(p));
    const shades=[...new Set(variants.map(v=>v.color).filter(Boolean))];
    let index=0, color='', size='';
    const track=card.querySelector('.shop-card-track');
    const links=card.querySelectorAll('a');
    function sync(){
      track.style.transform=`translateX(-${index*100}%)`;
      const count=card.querySelector('.slide-count');
      if(count)count.textContent=`${index+1}/${pictures.length}`;
      card.querySelectorAll('.card-color').forEach(b=>{
        const selected=shades[Number(b.dataset.color)]===color;
        b.classList.toggle('selected',selected);
        b.setAttribute('aria-pressed',String(selected));
      });
      const params=new URLSearchParams();
      if(color)params.set('color',color);
      if(size)params.set('size',size);
      links.forEach(a=>a.href=`/product/${encodeURIComponent(p.slug)}${params.size?'?'+params:''}`);
    }
    function move(delta){
      index=(index+delta+pictures.length)%pictures.length;
      color=variants.find(v=>v.image===pictures[index]&&v.color)?.color||'';
      sync();
    }
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer=null, visible=false, focused=false, touching=false, direction=1;
    function schedule(){
      if(timer!==null){clearInterval(timer);timer=null;}
      if(pictures.length>1&&visible&&!focused&&!touching&&!motion.matches&&!document.hidden){
        timer=setInterval(()=>{
          if(index===pictures.length-1)direction=-1;
          else if(index===0)direction=1;
          move(direction);
        },3500);
      }
    }
    if(pictures.length>1){
      if('IntersectionObserver' in window){
        const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;schedule();},{threshold:0.25});
        observer.observe(card);
      }else{visible=true;}
      card.addEventListener('focusin',()=>{focused=true;schedule();});
      card.addEventListener('focusout',e=>{if(!card.contains(e.relatedTarget)){focused=false;schedule();}});
      document.addEventListener('visibilitychange',schedule);
      motion.addEventListener('change',schedule);
      schedule();
    }
    card.querySelector('.slide-prev')?.addEventListener('click',()=>move(-1));
    card.querySelector('.slide-next')?.addEventListener('click',()=>move(1));
    card.querySelectorAll('.card-color').forEach(b=>b.addEventListener('click',()=>{
      color=shades[Number(b.dataset.color)];
      const variant=variants.find(v=>v.color===color&&(!size||v.size===size)&&v.image) || variants.find(v=>v.color===color&&v.image);
      if(variant)index=Math.max(0,pictures.indexOf(variant.image));
      sync();
    }));
    card.querySelector('select')?.addEventListener('change',e=>{
      size=e.target.value;
      const variant=variants.find(v=>v.size===size&&(!color||v.color===color)&&v.image);
      if(variant)index=Math.max(0,pictures.indexOf(variant.image));
      sync();
    });
    let startX=0,startY=0;
    const media=card.querySelector('.shop-card-media');
    media.addEventListener('touchstart',e=>{startX=e.touches[0].clientX;startY=e.touches[0].clientY;touching=true;schedule();},{passive:true});
    media.addEventListener('touchend',e=>{
      const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;
      if(pictures.length>1&&Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy))move(dx<0?1:-1);
      touching=false;schedule();
    },{passive:true});
    media.addEventListener('touchcancel',()=>{touching=false;schedule();},{passive:true});
    sync();
  });
}
