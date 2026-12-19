(()=>{
 const key='shippingVisitId',voucherKey='shippingVoucher';
 function visitId(){let id=sessionStorage.getItem(key);if(!id){id=crypto.randomUUID?crypto.randomUUID().replaceAll('-',''):Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');sessionStorage.setItem(key,id);}return id;}
 let pending;
 async function get(){const id=visitId();try{const old=JSON.parse(sessionStorage.getItem(voucherKey)||'null');if(old?.visitId===id&&old.expiresAt>Date.now()&&old.token)return old;}catch{} if(!pending)pending=fetch('/api/shipping-voucher/issue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visitId:id}),cache:'no-store'}).then(async r=>{const value=await r.json();if(!r.ok)throw Error(value.error||'Không lấy được voucher freeship.');sessionStorage.setItem(voucherKey,JSON.stringify(value));return value;}).finally(()=>pending=null);return pending;}
 window.shippingVoucher={visitId,get};
})();
