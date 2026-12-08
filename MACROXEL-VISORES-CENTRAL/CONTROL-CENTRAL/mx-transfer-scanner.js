/* Macroxel Control Central - camara de transferencias, extension v3: QR pequeños, confirmacion visual y escaneo continuo.
   No modifica inventarios: utiliza el carrito y validacion existentes. */
(function(){
  'use strict';
  if(window.__mxTransferCameraV1)return;
  window.__mxTransferCameraV1=true;
  const $=id=>document.getElementById(id);
  let overlay=null,status=null,html5Scanner=null,starting=null,scannerSupported=false;
  let active=false,busy=false,cycle=0,torch=false,trackedCode='',photoBusy=false;
  let stopping=Promise.resolve(),feedbackTimer=0,scanCount=0,scanPieces=0,greenUntil=0;
  const clean=s=>String(s==null?'':s).trim().replace(/\s+/g,'');
  const onlyDigits=s=>clean(s).replace(/\D/g,'');
  function notice(message){if(status)status.textContent=message;}
  function scanFeedback(kind,message){
    const box=$('mxScanPreview'),flag=$('mxScanFlag');
    if(!box||!flag)return;
    clearTimeout(feedbackTimer);
    box.dataset.feedback=kind;
    flag.textContent=message;
    flag.hidden=false;
    if(kind==='reading')return;
    feedbackTimer=setTimeout(()=>{delete box.dataset.feedback;flag.hidden=true;},kind==='success'?900:1500);
  }
  function resetFeedback(){
    clearTimeout(feedbackTimer);
    const box=$('mxScanPreview'),flag=$('mxScanFlag');
    if(box)delete box.dataset.feedback;
    if(flag)flag.hidden=true;
  }
  function recordSuccess(result){
    scanCount++;scanPieces+=Number(result?.pzs)||0;greenUntil=Date.now()+280;
    $('mxScanCount').textContent=scanCount+' lecturas agregadas · '+scanPieces+' pzs';
    $('mxScanLast').textContent=result?.message||'Producto agregado al carrito.';
    scanFeedback('success','✓ AGREGADO AL CARRITO');
    try{navigator.vibrate?.(80)}catch(_e){}
  }
  function buildUI(){
    if(overlay)return;
    const css=document.createElement('style');css.id='mx-scan-transfer-style';css.textContent=
      '#mxTransferScanner{min-height:42px;padding:8px 12px;border-radius:10px;background:#064e62;color:white;border:0;font-weight:800;white-space:nowrap;cursor:pointer}' +
      '#mxScanOverlay{position:fixed;inset:0;z-index:2147483100;background:rgba(2,16,30,.9);display:none;align-items:center;justify-content:center;padding:12px}' +
      '#mxScanOverlay.mx-open{display:flex}' +
      '#mxScanBox{width:min(520px,100%);background:#fff;color:#163240;border-radius:17px;padding:15px;max-height:calc(100dvh - 28px);overflow:auto;box-shadow:0 20px 70px #001a2b}' +
      '#mxScanPreview{position:relative;overflow:hidden;border-radius:10px;background:#061d29}' +
      '#mxScanReader{width:100%;height:auto;min-height:180px;max-height:48vh;overflow:hidden;background:#061d29;border-radius:10px}' +
      '#mxScanGuide{position:absolute;pointer-events:none;inset:19% 19%;border:2px solid rgba(255,255,255,.8);border-radius:12px;box-shadow:0 0 0 1px rgba(0,0,0,.3);z-index:2}' +
      '#mxScanPreview:after{content:"";position:absolute;inset:0;pointer-events:none;z-index:3;border-radius:10px}' +
      '#mxScanPreview[data-feedback="reading"]:after{box-shadow:inset 0 0 0 4px #fbbf24}' +
      '#mxScanPreview[data-feedback="success"]:after{background:rgba(34,197,94,.26);box-shadow:inset 0 0 0 7px #22c55e;animation:mxScanGreen .85s ease-out}' +
      '#mxScanPreview[data-feedback="error"]:after{box-shadow:inset 0 0 0 5px #ef4444}' +
      '@keyframes mxScanGreen{0%,35%{background:rgba(34,197,94,.48)}100%{background:rgba(34,197,94,.08)}}' +
      '#mxScanFlag{position:absolute;z-index:4;left:8px;right:8px;top:10px;padding:10px;border-radius:8px;background:#854d0e;color:white;text-align:center;font-weight:900;pointer-events:none}' +
      '#mxScanFlag[hidden]{display:none!important}' +
      '#mxScanPreview[data-feedback="success"] #mxScanFlag{background:#15803d}' +
      '#mxScanPreview[data-feedback="error"] #mxScanFlag{background:#b91c1c}' +
      '#mxScanCount{font-size:14px;font-weight:800;color:#166534;margin:8px 0 2px}' +
      '#mxScanLast{font-size:12px;font-weight:700;color:#166534;min-height:16px;overflow-wrap:anywhere}' +
      '#mxScanReader video{width:100%!important;max-height:48vh!important;object-fit:contain!important}' +
      '#mxScanReader img{display:none!important}' +
      '#mxScanPhoto{display:none}' +
      '#mxScanPhotoReader{position:fixed;left:-10000px;top:0;width:320px;pointer-events:none}' +
      '#mxScanBox button{min-height:42px;padding:9px 13px;border:0;border-radius:8px;font-weight:800;cursor:pointer}' +
      '#mxScanBox .mx-scan-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin:12px 0}' +
      '#mxScanManual{width:100%;min-height:44px;padding:8px;border:1px solid #aebfc7;border-radius:8px;font-size:17px;letter-spacing:.3px}' +
      '#mxScanBox .mx-scan-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}' +
      '#mxScanClose{background:#e7eef2;color:#193843}' +
      '#mxScanTorch{background:#dfecf2;color:#1a5465}' +
      '#mxScanSearch{background:#0d5162;color:white}' +
      '#mxScanStatus{font-size:12px;color:#33576a;min-height:28px;margin:9px 0;line-height:1.4}';
    document.head.appendChild(css);
    overlay=document.createElement('div');
    overlay.id='mxScanOverlay';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-label','Escanear productos para transferencia');
    overlay.innerHTML='<div id="mxScanBox"><div class="mx-scan-heading"><h3 style="margin:4px 0 12px">📷 Escáner de transferencias</h3><button type="button" id="mxScanClose" aria-label="Cerrar cámara">✕</button></div>'+
      '<div id="mxScanPreview"><div id="mxScanReader" aria-label="Vista de cámara escaneando códigos"></div><div id="mxScanGuide" aria-hidden="true"></div><div id="mxScanFlag" hidden aria-hidden="true"></div></div><div id="mxScanCount">0 lecturas agregadas · 0 pzs</div><div id="mxScanLast"></div><p id="mxScanStatus" role="status" aria-live="polite">Preparando cámara...</p>'+
      '<div class="mx-scan-actions"><button type="button" id="mxScanRepeat" disabled>Repetir código</button><button type="button" id="mxScanTorch">🔦 Linterna</button><button type="button" id="mxScanUpload">🖼 Leer foto del código</button><input id="mxScanPhoto" type="file" accept="image/*" /></div>'+
      '<label for="mxScanManual" style="font-size:12px;font-weight:800">Código manual (si la cámara no reconoce)</label>'+
      '<input id="mxScanManual" autocomplete="off" placeholder="0570.00 o código de barras" />'+
      '<div class="mx-scan-actions"><button type="button" id="mxScanSearch">Buscar producto</button></div>'+
      '<p style="font-size:11px;color:#607781;margin:0">Escanea un producto tras otro sin cerrar la cámara. Para repetir el mismo código, pulsa Repetir código. Revisa lotes y cantidades en el carrito; no se registra la transferencia hasta finalizar.</p></div>';
    document.body.appendChild(overlay);
    status=$('mxScanStatus');
    $('mxScanClose').addEventListener('click',stop);
    overlay.addEventListener('click',e=>{if(e.target===overlay)stop();});
    $('mxScanTorch').addEventListener('click',async()=>{
      try{
        if(!html5Scanner?.isScanning){notice('La cámara todavía no está activa.');return;}
        torch=!torch;
        await html5Scanner.applyVideoConstraints({advanced:[{torch}]});
        notice(torch?'Linterna encendida. Apunta al centro del código.':'Linterna apagada.');
      }catch(_e){torch=false;notice('Esta cámara no admite linterna desde el navegador.');}
    });
    $('mxScanRepeat').addEventListener('click',()=>{
      if(!active||busy||photoBusy)return;
      trackedCode='';$('mxScanRepeat').disabled=true;
      notice('Listo para volver a escanear el mismo código.');
    });
    $('mxScanUpload').addEventListener('click',()=>{$('mxScanPhoto')?.click();});
    $('mxScanPhoto').addEventListener('change',async(e)=>{
      const photoInput=e.currentTarget,file=photoInput.files?.[0];
      if(!file||!active||busy||photoBusy){photoInput.value='';return;}
      const myCycle=cycle;photoBusy=true;
      let scanner=null,reader=null;
      try{
        notice('Leyendo fotografía del código...');
        if(!await ensureLibrary())throw new Error('No se pudo iniciar el lector local.');
        if(!active||myCycle!==cycle)return;
        reader=document.createElement('div');reader.id='mxScanPhotoReader';document.body.appendChild(reader);
        scanner=new Html5Qrcode(reader.id,{formatsToSupport:acceptedFormats(),verbose:false});
        const result=await scanner.scanFile(file,false);
        if(active&&myCycle===cycle)await handleCode(result,true);
      }catch(error){if(active&&myCycle===cycle)notice('No se pudo leer la fotografía. '+(error?.message||''));}
      finally{try{await scanner?.clear();}catch(_e){}reader?.remove();photoInput.value='';photoBusy=false;}
    });
      $('mxScanManual').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();handleCode($('mxScanManual').value);}});
    $('mxScanSearch').addEventListener('click',()=>handleCode($('mxScanManual').value));
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)stop();});
    window.addEventListener('pagehide',stop);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
    window.addEventListener('mx-module-active-change',e=>{if(active&&e.detail?.active!=='transfer')stop();});
  }
  async function releaseCamera(){
    const current=html5Scanner;html5Scanner=null;torch=false;
    if(!current)return;
    try{if(current.isScanning)await current.stop();}catch(_e){}
    try{await current.clear();}catch(_e){}
  }
  function stop(){
    active=false;cycle++;trackedCode='';resetFeedback();
    if(overlay)overlay.classList.remove('mx-open');
    if($('mxScanRepeat'))$('mxScanRepeat').disabled=true;
    // Serializar el cierre con el arranque anterior.
    const pending=starting;
    stopping=stopping.catch(()=>{}).then(async()=>{if(pending)await pending.catch(()=>{});await releaseCamera();});
  }
    function keyCandidates(value){
    const raw=clean(value).toUpperCase();
    const d=onlyDigits(raw);
    const variants=new Set([raw]);
    if(/^\d{3}\.\d{3}\.\d{4}\.\d{2}$/.test(raw))variants.add(raw.slice(-7));
    if(/^\d{6}$/.test(d))variants.add(d.slice(0,4)+'.'+d.slice(4));
    if(/^\d{4}$/.test(d))variants.add(d+'.00');
    if(/^\d{1,3}$/.test(d))variants.add(d.padStart(4,'0')+'.00');
    return variants;
  }
  // Indices construidos una sola vez por fotografia: evitan recorrer CPM y todos los lotes al escanear.
  let cpmSource=null,cpmIndex=new Map(),barcodeSource=null,barcodeIndex=new Map(),fullLotsPromise=null;
  function addIndex(map,key,value){
    const k=clean(key).toUpperCase();if(!k)return;
    let bucket=map.get(k);if(!bucket){bucket=[];map.set(k,bucket);}
    if(!bucket.includes(value))bucket.push(value);
  }
  function cpmMatches(source,candidates,numeric){
    if(cpmSource!==source){
      cpmSource=source;cpmIndex=new Map();
      for(const p of source){
        const key=clean(p?.clave).toUpperCase(),short=key.slice(-7);
        if(!key)continue;
        for(const k of [key,short,onlyDigits(key),onlyDigits(short)])addIndex(cpmIndex,k,p);
      }
    }
    const matches=new Set();
    for(const k of [...candidates,numeric])for(const p of cpmIndex.get(clean(k).toUpperCase())||[])matches.add(p);
    return [...matches];
  }
  function indexBarcodes(rows){
    if(barcodeSource===rows)return;
    barcodeSource=rows;barcodeIndex=new Map();
    for(const r of Array.isArray(rows)?rows:[]){
      for(const code of [r?.codigo_barras,r?.codigoBarras,r?.barcode,r?.singleLot?.codigo_barras,r?.singleLot?.codigoBarras,r?.singleLot?.barcode])addIndex(barcodeIndex,code,r);
    }
  }
  function matchBarcode(raw,rows){
    indexBarcodes(rows);
    const found=barcodeIndex.get(clean(raw).toUpperCase())||[];
    return [...new Set(found.map(r=>clean(r.clave)).filter(Boolean))];
  }
  async function resolveCode(value){
    const raw=clean(value);
    if(!raw)return null;
    const numeric=onlyDigits(raw),codes=keyCandidates(raw);
    const cpm=Array.isArray(window.MX_DEFAULT_CPM)?window.MX_DEFAULT_CPM:[];
    const found=cpmMatches(cpm,codes,numeric);
    if(found.length===1)return{key:found[0].clave,barcode:'',candidateCount:1};
    if(found.length>1)return{key:raw,barcode:'',candidateCount:found.length};
    const hub=window.mxSharedInventoryHub;
    try{
      const local=hub?.localStocks?.()?.items||[];
      let keys=matchBarcode(raw,local);
      if(!keys.length)keys=matchBarcode(raw,hub?.lastLotsRows||[]);
      // Las claves CPM breves se resuelven localmente, sin descargar todos los lotes.
      // Una EAN/UPC desconocida si necesita consultar el indice completo.
      if(!keys.length&&numeric.length>=8&&typeof hub?.allLotsRows==='function'){
        if(!fullLotsPromise)fullLotsPromise=hub.allLotsRows(false).finally(()=>{fullLotsPromise=null});
        const rows=await fullLotsPromise;
        keys=matchBarcode(raw,Array.isArray(rows)?rows:[]);
      }
      if(keys.length===1)return{key:keys[0],barcode:raw,candidateCount:1};
      if(keys.length>1)return{key:raw,barcode:raw,candidateCount:keys.length};
    }catch(_e){}
    return{key:raw,barcode:'',candidateCount:0};
  }
  function decodeLabelQr(raw){
    const value=String(raw??'').trim();
    if(!value.startsWith('MXCPM1|'))return null;
    const parts=value.split('|');
    if(parts.length!==5)throw new Error('QR de etiqueta incompleto.');
    const data=parts.slice(1).map(v=>decodeURIComponent(v));
    return{clave:data[0],lote:data[1],caducidad:data[2],pzs:data[3]};
  }
  async function handleCode(raw,fromPhoto=false){
    if(!active||busy||(!fromPhoto&&photoBusy)||!clean(raw))return;
    const myCycle=cycle;
    busy=true;
    trackedCode=clean(raw);
    $('mxScanRepeat').disabled=true;
    try{$('mxScanManual').blur();}catch(_e){}
    scanFeedback('reading','CÓDIGO LEÍDO · VALIDANDO');
    notice('Código leído. Validando lote y piezas...');
    try{
      // Ceder un turno para pintar la señal antes de validar inventario.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(!active||myCycle!==cycle)return;
      const structured=decodeLabelQr(raw);
      const resolved=structured?null:await resolveCode(raw);
      const payload=structured||{clave:resolved?.key||'',barcode:resolved?.barcode||'',pzs:1};
      notice('Código leído. Validando lote y piezas con el inventario...');
      if(!active||myCycle!==cycle)return;
      if(!payload.clave)throw new Error('El código leído no corresponde a una clave CPM.');
      if(!requireTransferDirection())throw new Error('Selecciona el sentido de transferencia antes de agregar productos.');
      if(typeof window.mxTransferScanAdd!=='function')throw new Error('No se cargó el carrito de Transferencias. Actualiza la página.');
      const result=await window.mxTransferScanAdd(payload);
      const st=$('transferInventoryStatus');
      if(st)st.textContent=result?.message||'No se pudo incorporar el código.';
      if(!result?.ok){
        const cartSt=$('transferSendStatus');
        if(cartSt){cartSt.textContent=result?.message||'Código no encontrado.';cartSt.style.color='#991b1b';}
      }
      // El carrito ya fue actualizado por mxTransferScanAdd; evitar búsquedas redundantes.
      if(!result?.ok){
        const q=$('transferQ');if(q){q.value=payload.clave;q.dispatchEvent(new Event('input',{bubbles:true}));}
      }
      if(active&&myCycle===cycle){
        if(result?.ok)recordSuccess(result);
        else scanFeedback('error','NO AGREGADO · REVISA EL AVISO');
        notice((result?.message||'No se pudo incorporar el código.')+' · Escanea otro producto o pulsa Repetir código.');
        $('mxScanManual').value='';
      }
    }catch(e){
      const message='No se pudo agregar el escaneo: '+(e?.message||e);
      if(active&&myCycle===cycle){scanFeedback('error','NO AGREGADO');notice(message+' · Puedes intentar otro código.');}
      const st=$('transferInventoryStatus');if(st)st.textContent=message;
      const cartSt=$('transferSendStatus');if(cartSt){cartSt.textContent=message;cartSt.style.color='#991b1b';}
    }finally{busy=false;if(active&&myCycle===cycle)$('mxScanRepeat').disabled=false;}
  }
  function acceptedFormats(){
    const f=window.Html5QrcodeSupportedFormats||{};
    return ['QR_CODE','CODE_128','CODE_39','EAN_13','EAN_8','UPC_A','UPC_E','ITF','CODE_93']
      .map(k=>f[k]).filter(x=>Number.isInteger(x));
  }
  function ensureLibrary(){
    if(typeof window.Html5Qrcode==='function')return Promise.resolve(true);
    // La librería está incluida en el mismo repositorio; nunca depende de un CDN.
    const old=document.querySelector('script[data-mx-scanner-vendor]');
    if(old)return new Promise(resolve=>{
      if(typeof window.Html5Qrcode==='function')return resolve(true);
      old.addEventListener('load',()=>resolve(typeof window.Html5Qrcode==='function'),{once:true});
      old.addEventListener('error',()=>resolve(false),{once:true});
      setTimeout(()=>resolve(typeof window.Html5Qrcode==='function'),9000);
    });
    return new Promise(resolve=>{
      const s=document.createElement('script');s.dataset.mxScannerVendor='1';
      s.src=new URL('html5-qrcode.min.js',document.baseURI).href;
      s.onload=()=>resolve(typeof window.Html5Qrcode==='function');
      s.onerror=()=>resolve(false);
      document.head.appendChild(s);
      setTimeout(()=>resolve(typeof window.Html5Qrcode==='function'),9000);
    });
  }
  function createScanner(formats){
    // Safari puede no ofrecer BarcodeDetector; ZXing local sigue disponible.
    const opts={formatsToSupport:formats,verbose:false,useBarCodeDetectorIfSupported:true};
    try{return new Html5Qrcode('mxScanReader',opts);}
    catch(_e){return new Html5Qrcode('mxScanReader',{...opts,useBarCodeDetectorIfSupported:false});}
  }
  function enhanceCapture(scanner){
    // Adaptador sólo de esta instancia: la versión local de html5-qrcode reduce
    // el canvas al ancho CSS del teléfono. Restaurar píxeles reales del sensor.
    // Intercalar QR centrado (más detalle) y fotograma completo (todos los códigos).
    if(typeof scanner.scanContext!=='function')return;
    const original=scanner.scanContext;
    const qrFormat=window.Html5QrcodeSupportedFormats?.QR_CODE;
    let qrDecoder=null,frame=0;
    try{if(Number.isInteger(qrFormat))qrDecoder=createScanner([qrFormat]).qrcode;}catch(_e){}
    scanner.scanContext=function(success,error){
      if(!active||busy||photoBusy||Date.now()<greenUntil)return Promise.resolve(false);
      const video=this.renderedCamera?.getSurface?.(),canvas=this.canvasElement,ctx=this.context;
      const vw=video?.videoWidth||0,vh=video?.videoHeight||0;
      if(!canvas||!ctx||!vw||!vh)return original.call(this,success,error);
      const phase=frame++%3,detail=phase!==2&&!!qrDecoder;
      const fraction=detail ? 0.64 : 1;
      const sw=Math.max(1,Math.round(vw*fraction)),sh=Math.max(1,Math.round(vh*fraction));
      const sx=Math.round((vw-sw)/2),sy=Math.round((vh-sh)/2);
      const scale=Math.min(1,(detail?960:720)/Math.max(sw,sh));
      const w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
      const decoder=this.qrcode;
      try{
        if(canvas.width!==w)canvas.width=w;
        if(canvas.height!==h)canvas.height=h;
        ctx.setTransform(1,0,0,1,0,0);
        ctx.drawImage(video,sx,sy,sw,sh,0,0,w,h);
        if(detail)this.qrcode=qrDecoder;
        return original.call(this,success,error);
      }catch(_e){return original.call(this,success,error);}
      finally{this.qrcode=decoder;}
    };
  }
  async function startCamera(myCycle){
    const scanner=createScanner(acceptedFormats());
    enhanceCapture(scanner);
    html5Scanner=scanner;
    // La cámara trasera no requiere otra lectura reflejada por fotograma.
    const config={fps:20,disableFlip:true,videoConstraints:{
      facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}
    }};
    const onSuccess=(value)=>{
      if(!active||myCycle!==cycle||busy||photoBusy||!clean(value)||clean(value)===trackedCode)return;
      const input=$('mxScanManual');if(input)input.value=value;
      void handleCode(value);
    };
    try{
      await scanner.start({facingMode:'environment'},config,onSuccess,()=>{});
    }catch(primaryError){
      if(!active||cycle!==myCycle)return;
      // Reintentar con las restricciones mínimas sin forzar resolución.
      try{await scanner.start({facingMode:'environment'},{fps:20,disableFlip:true},onSuccess,()=>{});}
      catch(_e){
        if(!active||cycle!==myCycle)return;
        const devices=await Html5Qrcode.getCameras().catch(()=>[]);
        const rear=devices.find(d=>/back|rear|environment|trasera|posterior/i.test(d.label))||devices.at(-1);
        if(!rear)throw primaryError;
        await scanner.start(rear.id,{fps:20,disableFlip:true},onSuccess,()=>{});
      }
    }
    if(!active||myCycle!==cycle)return;
    try{
      const caps=scanner.getRunningTrackCapabilities?.()||{};
      if(Array.isArray(caps.focusMode)&&caps.focusMode.includes('continuous'))
        void scanner.applyVideoConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});
    }catch(_e){}
    if(!busy&&!trackedCode)notice('Cámara activa ✓ Centra el QR pequeño en el recuadro. Escanea productos consecutivamente.');
  }
  function requireTransferDirection(){
    const direction=$('transferDirection');
    if(direction?.value)return true;
    const msg='Selecciona primero el sentido de transferencia: Almacén → Estantes o Estantes → Almacén. Después activa el escáner.';
    const status=$('transferInventoryStatus');
    if(status)status.textContent=msg;
    const send=$('transferSendStatus');
    if(send){send.textContent=msg;send.style.color='#92400e';}
    if(direction){
      direction.focus();
      direction.scrollIntoView({block:'center',behavior:'smooth'});
    }
    return false;
  }
  function askTransferDirection(){
    buildUI();
    let choice=$('mxScanDirectionOverlay');
    if(!choice){
      choice=document.createElement('div');
      choice.id='mxScanDirectionOverlay';
      choice.style.cssText='position:fixed;inset:0;z-index:2147483200;background:rgba(2,16,30,.88);display:flex;align-items:center;justify-content:center;padding:16px';
      choice.innerHTML='<div role="dialog" aria-modal="true" aria-labelledby="mxScanDirectionTitle" style="background:white;color:#143543;width:min(450px,100%);border-radius:16px;padding:22px;box-shadow:0 18px 65px #00182b">'+
        '<h3 id="mxScanDirectionTitle" style="margin:0 0 12px;font-size:20px">Sentido de transferencia</h3>'+
        '<p style="margin:0 0 18px">Antes de activar el escáner, selecciona hacia dónde moverás los productos.</p>'+
        '<button type="button" data-mx-scan-dir="almacen" style="display:block;width:100%;padding:15px;margin:0 0 12px;background:#07596a;color:white;border:0;border-radius:10px;font-weight:800;font-size:16px">Almacén → Estantes</button>'+
        '<button type="button" data-mx-scan-dir="estantes" style="display:block;width:100%;padding:15px;margin:0 0 12px;background:#07596a;color:white;border:0;border-radius:10px;font-weight:800;font-size:16px">Estantes → Almacén</button>'+
        '<button type="button" data-mx-scan-cancel style="display:block;width:100%;padding:12px;border:1px solid #ccd6dc;background:#f3f6f8;border-radius:10px">Cancelar</button></div>';
      document.body.appendChild(choice);
      choice.querySelector('[data-mx-scan-cancel]').addEventListener('click',()=>choice.remove());
      choice.addEventListener('click',e=>{if(e.target===choice)choice.remove();});
      choice.querySelectorAll('[data-mx-scan-dir]').forEach(btn=>btn.addEventListener('click',()=>{
        const direction=$('transferDirection');
        const wanted=btn.dataset.mxScanDir;
        if(!direction){alert('No se encontró el selector de sentido de transferencia. Actualiza el visor.');return;}
        // Valores reales del selector del visor hospitalario: A2E y E2A.
        const requiredValue=wanted==='almacen'?'A2E':'E2A';
        const available=[...direction.options].some(option=>option.value===requiredValue);
        if(!available){
          alert('El selector de Transferencias no contiene el sentido '+requiredValue+'. Actualiza el visor.');
          return;
        }
        direction.value=requiredValue;
        // Sólo change: el visor ya procesa y conserva la selección en este evento.
        // Evitar una segunda validación/prompter y respetar cambios cancelados.
        direction.dispatchEvent(new Event('change',{bubbles:true}));
        if(direction.value!==requiredValue)return;
        choice.remove();
        void startCameraFlow();
      }));
    }
    choice.style.display='flex';
    choice.querySelector('[data-mx-scan-dir]')?.focus();
  }
  async function startCameraFlow(){
    if(!requireTransferDirection())return;
    buildUI();
    if(active)return;
    overlay.classList.add('mx-open');active=true;
    const myCycle=++cycle;
    trackedCode='';$('mxScanManual').value='';$('mxScanRepeat').disabled=true;
    scanCount=0;scanPieces=0;greenUntil=0;$('mxScanCount').textContent='0 lecturas agregadas · 0 pzs';$('mxScanLast').textContent='';resetFeedback();
    notice('Preparando lector de códigos y cámara…');
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
      notice('Para escanear necesitas abrir este visor en HTTPS y permitir la cámara. También puedes buscar la clave manualmente o leer una fotografía.');
      return;
    }
    try{
      await stopping;
      if(!active||myCycle!==cycle)return;
      const ready=await ensureLibrary();
      if(!ready)throw new Error('No se pudo cargar el lector integrado. Actualiza la página y comprueba que html5-qrcode.min.js exista junto al visor.');
      if(!active||myCycle!==cycle)return;
      scannerSupported=true;
      const task=startCamera(myCycle);starting=task;
      try{await task;}finally{if(starting===task)starting=null;}
    }catch(e){
      if(!active||myCycle!==cycle)return;
      const text=String(e?.message||e);
      notice('La cámara no pudo iniciar: '+text+'. Revisa los permisos o utiliza Leer foto del código.');
    }
  }
    function boot(){
    const b=$('mxTransferScanner');if(!b)return;
    b.addEventListener('click',e=>{
      e.preventDefault();
      const selected=$('transferDirection')?.value;
      // El sentido ya se eligió en el formulario o en el primer escaneo:
      // no volver a solicitarlo mientras siga seleccionado.
      if(selected==='A2E'||selected==='E2A')void startCameraFlow();
      else askTransferDirection();
    });
  }
  // Extensión Inventario QR para Ajustar inventario → Almacén.
  if(!document.querySelector('script[data-mx-inventario-qr]')){
    const extra=document.createElement('script');
    extra.dataset.mxInventarioQr='1';
    extra.src=new URL('mx-inventario-qr.js?v=20261112-v343-confirmacion-respaldo',document.baseURI).href;
    extra.onerror=()=>console.warn('Macroxel: no pudo cargar el modulo Inventario QR.');
    document.head.appendChild(extra);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();