const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let blocks=[],products=[],csrf='',dirty=false;
async function api(url,options={}){
  const response=await fetch(url,{credentials:'same-origin',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(data?.error||'Không tải được dữ liệu.');
  return data;
}
function message(text){$('#designMessage').textContent=text;}
function seed(){
  const result=[{type:'banner',title:'',columns:2,items:[]}];
  const active=products.filter(p=>p.active);
  for(let i=0;i<active.length;i+=12)result.push({type:'grid',title:i?'':'Gợi ý hôm nay',columns:3,items:active.slice(i,i+12).map(p=>({type:'product',productId:p.id}))});
  return result;
}
function changed(){dirty=true;message('Có thay đổi chưa lưu.');}
function productItem(){
  const p=products.find(x=>x.active);
  return p?{type:'product',productId:p.id}:null;
}
function render(){
  $('#blocks').innerHTML=blocks.map((b,i)=>`<article class="design-block" data-block="${i}">
    <div class="block-controls">
      <span class="drag-handle" draggable="true" data-drag-block="${i}" title="Kéo khung">⠿</span>
      <strong>${i+1}. ${{banner:'Banner',grid:'Lưới',row:'Hàng ngang'}[b.type]}</strong>
      <button data-action="up" ${i===0?'disabled':''}>↑</button><button data-action="down" ${i===blocks.length-1?'disabled':''}>↓</button>
      <button data-action="remove">Xóa khung</button>
    </div>
    ${b.type==='banner'?'<div class="banner-placeholder">Banner trang chủ</div>':`
      <label>Tiêu đề khung<input data-field="title" value="${esc(b.title)}" placeholder="Ví dụ Sản phẩm nổi bật"></label>
      ${b.type==='grid'?`<label>Số cột<select data-field="columns">${[1,2,3].map(n=>`<option ${b.columns===n?'selected':''} value="${n}">${n} cột</option>`).join('')}</select></label>`:''}
      ${b.type==='row'?`<label><input type="checkbox" data-field="autoScroll" ${b.autoScroll?'checked':''}> Tự chạy ngang</label>`:''}
      <div class="design-slots ${b.type==='row'?'row':''}" style="--cols:${b.columns||2}">
        ${b.items.map((item,j)=>{
          const product=products.find(p=>p.id===item.productId);
          const image=item.type==='product'?product?.images?.[0]:item.src;
          return `<div class="design-slot" data-slot="${j}">
            ${image?`<img src="${esc(image)}" alt="">`:'<div class="slot-placeholder">Chưa có ảnh</div>'}
            ${item.type==='product'?`<label>Sản phẩm<select data-field="product">
              ${products.filter(p=>p.active).map(p=>`<option value="${p.id}" ${p.id===item.productId?'selected':''}>${esc(p.name)}</option>`).join('')}
            </select></label>`:`<label>Tải ảnh<input type="file" accept="image/jpeg,image/png,image/webp" data-field="file"></label>
              <label>Hoặc link ảnh<input data-field="src" value="${esc(item.src)}" placeholder="https://…"></label>
              <label>Mô tả ảnh<input data-field="alt" value="${esc(item.alt)}"></label>
              <label>Link khi bấm (tùy chọn)<input data-field="href" value="${esc(item.href)}" placeholder="/product/…"></label>`}
            <div class="slot-controls"><span class="drag-handle" draggable="true" data-drag-slot="${j}" title="Kéo vị trí">⠿</span>
              <button data-action="left" ${j===0?'disabled':''}>←</button><button data-action="right" ${j===b.items.length-1?'disabled':''}>→</button><button data-action="remove-slot">Xóa</button></div>
          </div>`;
        }).join('')}
      </div>
      <div class="add-slot"><button data-action="add-product" ${b.items.length>=12?'disabled':''}>＋ Sản phẩm</button>
        <button data-action="add-image" ${b.items.length>=12?'disabled':''}>＋ Ảnh</button></div>
    `}
  </article>`).join('')||'<p>Chưa có khung. Thêm một khung ở bên trên.</p>';
}
function move(array,from,to){
  if(from<0||to<0||from>=array.length||to>=array.length)return;
  array.splice(to,0,array.splice(from,1)[0]);
}
document.querySelectorAll('[data-add]').forEach(button=>button.onclick=()=>{
  if(blocks.length>=15){message('Tối đa 15 khung.');return;}
  const type=button.dataset.add;
  blocks.push({type,title:'',columns:2,autoScroll:type==='row',items:type==='banner'?[]:[productItem()].filter(Boolean)});
  changed();render();
});
$('#blocks').addEventListener('click',e=>{
  const button=e.target.closest('[data-action]');if(!button)return;
  const i=Number(button.closest('[data-block]').dataset.block),b=blocks[i];
  const slot=button.closest('[data-slot]'),j=slot?Number(slot.dataset.slot):-1;
  switch(button.dataset.action){
    case 'up':move(blocks,i,i-1);break;
    case 'down':move(blocks,i,i+1);break;
    case 'remove':blocks.splice(i,1);break;
    case 'left':move(b.items,j,j-1);break;
    case 'right':move(b.items,j,j+1);break;
    case 'remove-slot':b.items.splice(j,1);break;
    case 'add-product':{const item=productItem();if(!item){message('Hãy thêm sản phẩm đang bán trước.');return;}b.items.push(item);break;}
    case 'add-image':b.items.push({type:'image',src:'',alt:'',href:''});break;
  }
  changed();render();
});
$('#blocks').addEventListener('input',e=>{
  const field=e.target.dataset.field;if(!field||e.target.type==='file')return;
  const block=e.target.closest('[data-block]');if(!block)return;
  const b=blocks[Number(block.dataset.block)],slot=e.target.closest('[data-slot]');
  if(!slot){b[field]=field==='columns'?Number(e.target.value):e.target.type==='checkbox'?e.target.checked:e.target.value;}
  else{
    const item=b.items[Number(slot.dataset.slot)];
    if(field==='product')item.productId=Number(e.target.value);
    else item[field]=e.target.value;
  }
  changed();
});
async function imageData(file){
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    let src=canvas.toDataURL('image/webp',.7);
    for(let q=.6;src.length>500000&&q>=.3;q-=.1)src=canvas.toDataURL('image/webp',q);
    if(src.length>600000)throw Error('Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.');
    return src;
  }finally{bitmap.close?.();}
}
$('#blocks').addEventListener('change',async e=>{
  if(e.target.dataset.field==='product'){render();return;}
  if(e.target.dataset.field!=='file'||!e.target.files[0])return;
  const block=e.target.closest('[data-block]'),slot=e.target.closest('[data-slot]');
  const item=blocks[Number(block.dataset.block)].items[Number(slot.dataset.slot)];
  $('#publish').disabled=true;message('Đang xử lý ảnh…');
  try{item.src=await imageData(e.target.files[0]);changed();render();}
  catch(err){message(err.message||'Không đọc được ảnh.');}
  finally{$('#publish').disabled=false;}
});
let drag=null;
$('#blocks').addEventListener('dragstart',e=>{
  const handle=e.target.closest('[data-drag-block],[data-drag-slot]');if(!handle)return;
  const i=Number(handle.closest('[data-block]').dataset.block);
  drag=handle.dataset.dragBlock!==undefined?{block:i}:{block:i,slot:Number(handle.dataset.dragSlot)};
  e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','move');
});
$('#blocks').addEventListener('dragover',e=>{if(drag&&e.target.closest('[data-block]'))e.preventDefault();});
$('#blocks').addEventListener('drop',e=>{
  const block=e.target.closest('[data-block]');if(!drag||!block)return;
  e.preventDefault();const i=Number(block.dataset.block),slot=e.target.closest('[data-slot]');
  if(drag.slot===undefined)move(blocks,drag.block,i);
  else if(slot&&drag.block===i)move(blocks[i].items,drag.slot,Number(slot.dataset.slot));
  else if(drag.block!==i&&blocks[i].type!=='banner'&&blocks[i].items.length<12){
    blocks[i].items.push(blocks[drag.block].items.splice(drag.slot,1)[0]);
  }
  drag=null;changed();render();
});
$('#blocks').addEventListener('dragend',()=>drag=null);
$('#resetLayout').onclick=()=>{blocks=seed();changed();render();};
$('#publish').onclick=async()=>{
  if(blocks.some(b=>b.items.some(i=>i.type==='image'&&!i.src))){message('Hãy tải ảnh hoặc nhập link cho mọi khung ảnh.');return;}
  const body=JSON.stringify(blocks);
  if(new Blob([body]).size>3800000){message('Tổng ảnh quá lớn. Hãy dùng ít ảnh hơn hoặc link ảnh.');return;}
  $('#publish').disabled=true;
  try{await api('/api/admin/storefront-layout',{method:'PUT',headers:{'x-csrf-token':csrf},body});dirty=false;message('Đã lưu bố cục trang chủ.');}
  catch(err){message(err.message);}
  finally{$('#publish').disabled=false;}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
(async()=>{
  try{
    await api('/api/admin/me');
    const [token,list,layout]=await Promise.all([api('/api/csrf'),api('/api/admin/products'),api('/api/storefront-layout')]);
    csrf=token.token;products=list;blocks=layout??seed();render();
  }catch(err){message(err.message);}
})();
