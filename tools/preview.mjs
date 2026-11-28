// Preview server for the Angular preview build. All API replies are in-memory fixtures.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist/preview');
const port=Number(process.env.PILO_PREVIEW_PORT || 4317);
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.txt':'text/plain','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf','.ico':'image/x-icon'};
const now=new Date(), local=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago'}).format(now);
const epoch=Date.parse(local+'T12:00:00Z'), year=Number(local.slice(0,4));
const iso=(offset,prior=0)=>{const d=new Date(epoch+offset*86400000);d.setUTCFullYear(d.getUTCFullYear()-prior);return d.toISOString().slice(0,10);};
const dmy=d=>d.split('-').reverse().join('-');
const catalog=[
 ['Colegio Arrayán','3° A','Bariloche',-3,4],['Instituto del Pacífico','3° B','Puerto Varas',-2,5],['Liceo Cordillera','4° A','Pucón',-1,6],
 ['Colegio Valle Andino','3° A','Bariloche',1,7],['Colegio Los Canelos','3° C','Chiloé',2,8],['Instituto Mirador','4° B','Valdivia',4,9],
 ['Colegio Río Claro','3° B','Frutillar',4,10],['Liceo Valle Verde','3° A','Pucón',6,11],['Instituto Las Araucarias','4° A','Puerto Varas',7,13],
 ['Colegio Bahía Azul','3° A','Bariloche',9,16],['Colegio Altos del Sur','4° B','Chiloé',15,22],['Liceo Senderos','3° B','Valdivia',22,28],
 ['Colegio Vista Lago','3° A','Frutillar',-16,-10],['Instituto Nuevo Horizonte','3° D','Pucón',-22,-16],['Colegio Los Robles','4° A','Puerto Varas',-31,-25],['Colegio del Bosque','3° C','Chiloé',-35,-29]];
const tours=[0,1].flatMap(prior=>catalog.slice(0,prior?9:catalog.length).map(([school,course,dest,start,end],i)=>{
  const id=(prior?9200:9100)+i, season=String(year-prior), partial=[3,4,5,7,9,10].includes(i);
  return {tourSalesId:id,tourSalesUuid:'DEMO-'+season+'-'+i,tourSalesInit:dmy(iso(start,prior)),tourSalesFinal:dmy(iso(end,prior)),collegeName:school,addCourse:course,tour:dest,
  detalle:{toursName:dest,seasonClient:season,nameClient:school,courseClient:course,communesName:'Comuna de demostración'},tourSalesBusSelected:!(partial && i%2===1),
  tourSalesCoordinatorSelected:i!==4,tourSalesTripulationSelected:partial&&i%3===0?0:1,addTripulation:!(partial&&i%3===0),addProgramDoc:i!==7,addSegurityPolicyDoc:!(partial&&i%2===0),addAlumnListDocComputed:true,alumnosCount:25+i,addAlumnListDoc:true,communeName:'Comuna de demostración'};
}));
const names=[['Clara','Ríos'],['Tomás','Vega'],['Elena','Prado'],['Mateo','Solís'],['Alma','Lagos']];
const assign=(t,i)=>({assignmentId:t.tourSalesId*10+i,coordinatorId:i+1,name:names[i][0],lastname:names[i][1],rut:'demo-'+i,active:true});
function team(t){const i=t.tourSalesId%100;return t.tourSalesCoordinatorSelected?(i===0?[assign(t,0),assign(t,3)]:[assign(t,i%5)]):[];}
const places=[[-41.138,-71.312],[-41.318,-72.985],[-39.275,-71.974],[-41.131,-71.32],[-42.48,-73.76]];
function hitoRows(t){const i=t.tourSalesId%100,prior=t.tourSalesId>=9200;
  if(i>2 && i<12)return [];const n=i===0?12:i===1?8:4,staff=team(t);
  return Array.from({length:n},(_,k)=>{const a=staff[k%staff.length],xy=places[i%5];
    return {binnacleDetailId:t.tourSalesId*100+k,binnacleTitulo:['Llegada al hotel','Visita al lago','Salida del grupo','Encuentro en el mirador'][k%4],binnacleDescripcion:'Actividad registrada durante la gira de demostración.',binnacleFecha:iso(catalog[i][3]+k%2,prior),binnacleHora:'10:30',binnacleLatitud:String(xy[0]+.005*k),binnacleLongitud:String(xy[1]-.008*k),author:a?{coordinatorId:a.coordinatorId,name:a.name,lastname:a.lastname}:null};});
}
function internal(t){const n=t.tourSalesId%4+1;return Array.from({length:n+1},(_,i)=>({id:'demo-'+t.tourSalesId+'-'+i,category:i<n?'VOUCHER':'GENERAL',name:i<n?['Traslado al hotel','Visita guiada','Excursión al lago','Servicio de almuerzo'][i]:'Indicaciones de la gira',originalName:'documento-demo.txt',sizeBytes:38,createdAt:iso(-1)+'T13:00:00Z',activityName:i===0?'Traslado de llegada':null}));}
function publicDocs(t){return [{documentId:'demo',documentType:'gira',documentName:'programa-demo.txt',tourId:String(t.tourSalesId),typeKey:'gira',visibleToAll:true}];}
function galleryRows(trip) {
  return hitoRows(trip).map(h => ({...h, photoIds:[1,2,3].map(i => h.binnacleDetailId*10+i)}));
}
function archiveFolder(t) {
  const docs=internal(t);
  return {id:t.tourSalesId, code:t.tourSalesUuid, school:t.collegeName, course:t.addCourse,
    destination:t.tour, departure:t.tourSalesInit, season:t.detalle.seasonClient,
    coordinators:team(t).map(a=>[a.name,a.lastname].join(' ')),
    vouchers:docs.filter(f=>f.category==='VOUCHER').length,
    documents:publicDocs(t).filter(f=>f.documentName?.trim()).length+docs.filter(f=>f.category==='GENERAL').length,
    photos:galleryRows(t).reduce((sum,h)=>sum+h.photoIds.length,0)};
}
function api(req,res,u){const p=u.pathname,q=u.searchParams;
 const send=(data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(p==='/api/auth/login')return send({error:'Use la entrada de demostración'},403);
 if(!['GET','HEAD'].includes(req.method)&&!(p==='/api/tour/sales/web/bestCoordinator'&&req.method==='POST'))return send({error:'Vista previa de solo lectura'},405);
 if(!req.headers.authorization?.includes('papigiras-fixture-only'))return send({},401);
 const gallery=p.match(/^\/api\/tour\/sales\/web\/tours\/(\d+)\/hitos(?:\/(\d+)\/photos\/(\d+))?$/);
 if(gallery){
   const trip=tours.find(row=>row.tourSalesId===Number(gallery[1]));
   if(!trip)return send({},404);
   const rows=galleryRows(trip);
   if(!gallery[2])return send(rows);
   if(!rows.some(h=>h.binnacleDetailId===Number(gallery[2])&&h.photoIds.includes(Number(gallery[3]))))return send({},404);
   res.writeHead(200,{'Content-Type':'image/jpeg'});res.end(Buffer.from(thumb,'base64'));return;
 }
 const match=p.match(/\/tours\/(\d+)\/coordinators/);
 const id=Number(q.get('tourId')||q.get('idTour')||q.get('idtour')||q.get('id')||(match||[])[1]);
 const t=tours.find(v=>v.tourSalesId===id);
 if(p==='/api/tour/sales/web/files/overview')return send(tours.map(archiveFolder));
 if(p.endsWith('/getFull')||p==='/api/tour/sales/web/get')return send(tours);
 if(p.endsWith('/bestCoordinator'))return send(tours.filter(v=>Number(v.detalle.seasonClient)===Number(q.get('year'))).map(v=>({tourSalesUuid:v.tourSalesUuid,cantidadFotos:hitoRows(v).length*3,cantidadHitos:hitoRows(v).length,tourTripulationNameId:team(v)[0]?.name||'',nameClient:v.collegeName,courseClient:v.addCourse})));
 if(p.endsWith('/get/report'))return send(tours.flatMap(v=>team(v).map(a=>({coordinatorRut:a.rut,coordinatorName:a.name,coordinatorLastname:a.lastname,tourSalesUuid:v.tourSalesUuid,tourSalesInit:v.tourSalesInit,tourSalesFinal:v.tourSalesFinal,hasSharedLocation:true}))));
 if(p.endsWith('/get/countbyyear'))return send(Object.fromEntries([year,year-1].map(y=>[y,tours.filter(v=>+v.detalle.seasonClient===y).length])));
 if(p.endsWith('/get/count'))return send(p.includes('passenger')?tours.reduce((n,v)=>n+v.alumnosCount,0):tours.length);
 if(p.includes('/images/demo-')){const i=Number(p.split('-').pop())%5;
   res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" rx="30" fill="'+['#347e68','#89602e','#6c66a0','#54798c','#90576b'][i]+'"/><text x="30" y="37" text-anchor="middle" font-family="sans-serif" font-size="22" fill="white">'+names[i].map(s=>s[0]).join('')+'</text></svg>');return;}
 if(p==='/api/tour/sales/web/download'||p.startsWith('/app/services/internal-documents/')){res.writeHead(200,{'Content-Type':'text/plain'});res.end('Documento ficticio de la vista previa.');return;}
 if(t&&p.endsWith('/get/tripulation'))return send(t.tourSalesTripulationSelected ? [{tourTripulationId:101,tourTripulationTypeId:1,tourTripulationNameId:'Conductor de demostración'}] : []);
 if(t&&p.endsWith('/get/bus'))return send(t.tourSalesBusSelected ? [{tourTripulationBusPatent:'DEMO01',tourTripulationBusBrand:'Turismo',tourTripulationBusModel:'Viaje',tourTripulationBusYear:2024,tourTripulationBusEnterprise:'Flota Cordillera'}] : []);
 if(t&&match)return send(team(t));if(t&&p.endsWith('/get/create-hito'))return send(hitoRows(t));
 if(t&&p.endsWith('/gps/data'))return send(team(t).map((a,j)=>{const i=t.tourSalesId%100,xy=places[i%5];return {coordinatorId:a.coordinatorId,coordinatorName:a.name,coordinatorLastname:a.lastname,latitude:xy[0]-.012*j+.002*Math.sin(Date.now()/60000),longitude:xy[1]+.018*j,recordedAt:new Date(Date.now()-(j?56*60000:4000)).toISOString(),sharingEnabled:!j};}));
 if(t&&p==='/app/services/internal-documents')return send(internal(t));
 if(t&&p.endsWith('/getDocument'))return send(publicDocs(t));
 if(t&&p.endsWith('/get/detail/create-hito'))return send({photoIds:[1,2,3],thumbnails:[thumb,thumb,thumb],images:[],missingImageCount:0});
 if(t&&p.endsWith('/get/detail/create-hito/photo')){res.writeHead(200,{'Content-Type':'image/jpeg'});res.end(Buffer.from(thumb,'base64'));return;}
 if(p==='/api/coordinator/web/get')return send(names.map(([first,last],i)=>({coordinatorId:i+1,coordinatorName:first,coordinatorLastname:last,coordinatorRut:'DEMO-'+i,coordinatorOficina:i%2?'Centro':'Sur',coordinatorEmpresa:'Agencia de demostración',coordinatorCorreo:'equipo'+i+'@example.invalid',coordinatorCelular:''})));
 if(p==='/api/buses/getAll')return send(['Flota Cordillera','Transportes del Lago','Flota Cordillera','Patagonia Sur','Transportes del Lago'].map((empresa,i)=>({id:i+1,patente:'DEMO0'+(i+1),modelo:['Panorámico','Turismo','Ejecutivo','Doble piso','Minibús'][i],marca:'Bus de muestra',anoBus:2024-i%3,empresa,capacidad:[42,45,40,54,18][i]})));
 if(t && p==='/api/tour/sales/web/getDetails')return send({cantidadHombres:1,cantidadMujeres:1,acompananteMasculino:1,acompananteFemenino:0});
 if(t && p==='/api/passenger/web/get/tour')return send([{passengersId:11,passengersIdentification:'DEMO-11',passengersNames:'Ariel',passengersFatherLastName:'de muestra',passengersDiet:'Estándar'},{passengersId:12,passengersIdentification:'DEMO-12',passengersNames:'Daniela',passengersFatherLastName:'de muestra'}]);
 if(t && p==='/api/passenger/web/get/tour/adult')return send([{passengersId:13,passengersIdentification:'DEMO-13',passengersNames:'Alex',passengersFatherLastName:'de muestra'}]);
 if(p==='/api/passenger/web/get/all')return send([tours[0],tours[1],tours[tours.length-1]].map((t,i)=>({passengersId:i+1,passengersIdentification:'DEMO-0'+(i+1),passengersFatherLastName:'de muestra',passengersNames:['Ariel','Daniela','René'][i],passengersSex:'',passengersBirthDate:'',codigoGira:t.tourSalesUuid,collegeName:t.collegeName,passengersCourse:t.addCourse,medicalRecord:false})));
 if(p==='/api/comunnes/web/get/college')return send(catalog.map(([name],i)=>({id:i+1,name,numeral:i+1})));
 if(p==='/api/activities/web/get')return send([{itinerary_id:1,itinerary_name:'Visita guiada',itinerary_description:'Recorrido por el lago'}]);
 if(p==='/api/branches/web/get')return send([{branchId:1,branchName:'Oficina de prueba'}]);
 if(p==='/api/comunnes/web/get')return send([{communesId:1,communesName:'Comuna de ejemplo',branchName:'Oficina de prueba'}]);
 if(p==='/api/suppliers/web/get')return send([{suppliers_id:1,nameSuppliers:'Traslados de ejemplo',contactSuppliers:'Equipo de prueba',emailSuppliers:'contacto@example.invalid'}]);
 if(p==='/api/tours/web/get')return send([{tours_id:1,toursName:'LAG',longName:'Circuito de los lagos',tour_day_quantity:'6',tour_nigth_quantity:'5',descripcion:'Programa de ejemplo'}]);
 if(p.includes('/get')||p.endsWith('/list'))return send([]);return send({},404);
}
const thumb=fs.readFileSync(new URL('./fixtures/lago-demo.jpg',import.meta.url)).toString('base64');
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');if(!['127.0.0.1','localhost'].includes(u.hostname)||!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||'')){res.writeHead(403);return res.end();}
 res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob: https://server.arcgisonline.com; font-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'self'");
 if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/app/services/'))return api(req,res,u);
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end();}
 if(u.pathname==='/'||u.pathname==='/vista-previa'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});return res.end('<!doctype html><html lang="es"><title>Papigiras · Vista previa</title><script>localStorage.setItem("token","papigiras-fixture-only");location.replace("/dashboard")</script></html>');}
 let file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){if(path.extname(file)){res.writeHead(404);return res.end();}file=path.join(root,'index.html');}
 if(!fs.existsSync(file)){res.writeHead(503,{'Content-Type':'text/plain;charset=utf-8'});return res.end('Preparando la vista previa');}
 const ext=path.extname(file);res.writeHead(200,{'Content-Type':(mime[ext]||'application/octet-stream')+(ext==='.html'?';charset=utf-8':''),'Cache-Control':'no-cache'});
 if(ext==='.html')return res.end(fs.readFileSync(file,'utf8').replace('<head>','<head><meta name="papigiras-agency" content="América Travel">'));fs.createReadStream(file).pipe(res);
}).listen(port,'127.0.0.1',()=>console.log('Vista previa local en http://127.0.0.1:'+port+'/vista-previa'));
