const money=n=>new Intl.NumberFormat('vi-VN').format(Number(n)||0)+'₫';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const readItems=key=>{try{return JSON.parse(sessionStorage.getItem(key)||'[]')}catch{return[]}};
const writeItems=(key,items)=>sessionStorage.setItem(key,JSON.stringify(items));
let products=[],shippingFee=30000,voucher=null;
let items=readItems('shopCart');
let saved=readItems('shopSavedItems');
const $=s=>document.querySelector(s);

function syncCheckout(){
  sessionStorage.setItem('checkoutItems',JSON.stringify(items.filter(item=>item.selected!==false).map(item=>({...item,price:Number(products.find(p=>p.id===item.productId)?.salePrice??item.price)}))));
  sessionStorage.removeItem('checkoutItem');
}
function render(){
  const selectedItems=items.filter(item=>item.selected!==false),subtotal=selectedItems.reduce((sum,item)=>sum+Number(products.find(p=>p.id===item.productId)?.salePrice??item.price)*item.quantity,0);
  const count=items.reduce((sum,item)=>sum+item.quantity,0);
  $('#cart-title-count').textContent=count?`(${count})`:'';
  const fee=selectedItems.length?shippingFee:0,discount=Math.floor(fee*(voucher?.percent||0)/100),total=subtotal+fee-discount;
  $('#cart-subtotal').textContent=money(subtotal);$('#cart-shipping').textContent=selectedItems.length?money(fee):'—';$('#cart-shipping-discount').textContent=selectedItems.length?'−'+money(discount):'—';$('#cart-total').textContent=money(total);$('#mobile-cart-total').textContent=money(total);
  $('#shipping-voucher').textContent=voucher?`Voucher ${voucher.percent}% phí ship · ${voucher.code} · dùng trong phiên này`:'Đang nhận voucher freeship…';$('#shipping-voucher-summary').textContent=voucher?`Voucher ${voucher.percent}% · ${voucher.code}`:'Đang tải…';
  $('#voucher-list').innerHTML=voucher?`<article class="voucher-card"><div class="voucher-percent">${voucher.percent}<small>%</small></div><div class="voucher-info"><b>Voucher Freeship</b><span>Mã: ${esc(voucher.code)}</span><small>Giảm ${money(discount)} phí vận chuyển · áp dụng cho phiên này</small></div><span class="voucher-selected">✓ Đã nhận</span></article>`:'<p class="muted">Đang tải voucher…</p>';
  const checkout=$('#cart-checkout'),mobileCheckout=$('#mobile-cart-checkout');
  checkout.classList.toggle('is-disabled',!items.length);mobileCheckout.classList.toggle('is-disabled',!items.length);
  checkout.setAttribute('aria-disabled',String(!items.length));mobileCheckout.setAttribute('aria-disabled',String(!items.length));
  $('#cart-items').innerHTML=items.length?items.map((item,index)=>{const p=products.find(x=>x.id===item.productId)||{},price=Number(p.salePrice??item.price);return `<article class="cart-item"><label class="cart-select"><input type="checkbox" data-select="${index}" ${item.selected!==false?'checked':''} aria-label="Chọn ${esc(item.name||p.name)} để thanh toán"><span></span></label><a class="cart-thumb" href="/product/${encodeURIComponent(p.slug||'')}"><img src="${esc(item.image||p.images?.[0]||'https://placehold.co/180x180/f2f2f2/555?text=Product')}" alt="${esc(item.name)}"></a><div class="cart-item-info"><a class="cart-item-name" href="/product/${encodeURIComponent(p.slug||'')}">${esc(item.name||p.name)}</a><p class="cart-variant">${esc(item.size||'')} ${esc(item.color||'')}</p><div class="cart-price-row"><b>${money(price)}</b>${p.originalPrice&&p.originalPrice>price?`<del>${money(p.originalPrice)}</del>`:''}</div><div class="cart-item-actions"><div class="qty-control"><button type="button" data-qty="${index}" data-change="-1" aria-label="Giảm số lượng">−</button><span>${item.quantity}</span><button type="button" data-qty="${index}" data-change="1" aria-label="Tăng số lượng">＋</button></div><button class="text-action" type="button" data-save="${index}">Lưu để mua sau</button><button class="text-action remove-action" type="button" data-remove="${index}">Xóa</button></div></div></article>`}).join(''):'<div class="cart-empty"><div class="empty-cart-icon">🛒</div><h2>Giỏ hàng đang trống</h2><p>Chọn món bạn thích rồi quay lại đây thanh toán nhé.</p><a class="btn primary" href="/">Khám phá sản phẩm</a></div>';
  $('#saved-section').hidden=!saved.length;
  $('#saved-items').innerHTML=saved.map((item,index)=>{const p=products.find(x=>x.id===item.productId)||{};return `<article class="cart-item saved-item"><a class="cart-thumb" href="/product/${encodeURIComponent(p.slug||'')}"><img src="${esc(item.image||p.images?.[0]||'https://placehold.co/180x180/f2f2f2/555?text=Product')}" alt="${esc(item.name)}"></a><div class="cart-item-info"><b class="cart-item-name">${esc(item.name||p.name)}</b><div class="cart-price-row"><b>${money(p.salePrice??item.price)}</b></div><div class="cart-item-actions"><button class="text-action" type="button" data-restore="${index}">Thêm lại vào giỏ</button><button class="text-action remove-action" type="button" data-saved-remove="${index}">Xóa</button></div></div></article>`}).join('');
  const suggestions=products.filter(p=>!items.some(i=>i.productId===p.id)).slice(0,4);
  $('#recommend-items').innerHTML=suggestions.map(p=>`<a class="recommend-card" href="/product/${encodeURIComponent(p.slug)}"><img src="${esc(p.images?.[0]||'https://placehold.co/220x220/f2f2f2/555?text=Product')}" alt="${esc(p.name)}"><b>${esc(p.name)}</b><span>${money(p.salePrice)}</span></a>`).join('');
  writeItems('shopCart',items);writeItems('shopSavedItems',saved);syncCheckout();
}
function eventIndex(target,attribute){const button=target.closest(`[${attribute}]`);return button?Number(button.getAttribute(attribute)):-1;}
document.addEventListener('change',event=>{const box=event.target.closest('[data-select]');if(box){items[Number(box.dataset.select)].selected=box.checked;render();}});
document.addEventListener('click',event=>{
  const qty=event.target.closest('[data-qty]');
  if(qty){const index=Number(qty.dataset.qty);items[index].quantity=Math.max(1,Math.min(20,items[index].quantity+Number(qty.dataset.change)));render();return;}
  const remove=eventIndex(event.target,'data-remove');if(remove>=0){items.splice(remove,1);render();window.shopNotice('Đã xóa sản phẩm khỏi giỏ.',{type:'info'});return;}
  const save=eventIndex(event.target,'data-save');if(save>=0){saved.unshift(items.splice(save,1)[0]);render();window.shopNotice('Đã lưu sản phẩm để mua sau.',{type:'success'});return;}
  const restore=eventIndex(event.target,'data-restore');if(restore>=0){items.push(saved.splice(restore,1)[0]);render();return;}
  const savedRemove=eventIndex(event.target,'data-saved-remove');if(savedRemove>=0){saved.splice(savedRemove,1);render();return;}
});
for(const selector of ['#cart-checkout','#mobile-cart-checkout'])$(selector).addEventListener('click',event=>{if(!items.length){event.preventDefault();window.shopNotice('Giỏ hàng đang trống. Chọn sản phẩm để thêm vào giỏ nhé.',{type:'info'});}});
const drawer=$('#voucher-drawer');$('#open-vouchers').onclick=()=>{drawer.hidden=false;document.body.classList.add('voucher-open');};$('#close-vouchers').onclick=()=>{drawer.hidden=true;document.body.classList.remove('voucher-open');};drawer.addEventListener('click',event=>{if(event.target===drawer){drawer.hidden=true;document.body.classList.remove('voucher-open');}});$('#use-voucher').onclick=()=>{drawer.hidden=true;document.body.classList.remove('voucher-open');window.shopNotice('Voucher freeship đã được áp dụng cho đơn hàng này.',{type:'success'});};document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!drawer.hidden){drawer.hidden=true;document.body.classList.remove('voucher-open');}});
Promise.all([fetch('/api/products').then(r=>r.ok?r.json():Promise.reject()),fetch('/api/store-settings').then(r=>r.ok?r.json():Promise.reject()),window.shippingVoucher.get()]).then(([p,s,v])=>{products=p;shippingFee=s.shippingFee;voucher=v;render();}).catch(()=>{render();window.shopNotice('Không tải được phí ship hoặc voucher. Hãy thử tải lại trang.',{type:'warning'});});
