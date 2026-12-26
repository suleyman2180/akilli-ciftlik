window.CinarAPI={getFarmId:()=>1,setFarmId(){},setCsrf(){},updateQueueBadge(){},queueList:async()=>[],cacheSet:async()=>{},cacheGet:async()=>null};
const day = new Date();
const iso = d=>new Date(+day+d*86400000).toLocaleDateString('sv-SE');
CinarAPI.request=async k=>k==='bootstrap'?{active_farm_id:1,farms:[{id:1,name:'Demo Çiftlik',city:'İzmir',latitude:38.42,longitude:27.14}],animals:['Kara','Yıldız','Papatya','Bulut','Kınalı','Badem'].map((name,i)=>({id:i+1,name,tag_id:'TR-00'+(i+1),type:i<4?'Büyükbaş':'Küçükbaş',breed:i<4?'Simental':'Kıvırcık',sex:'Dişi',age:'2 yaş',barn_id:1,barn_name:'Merkez Ahır',status:'aktif'})),
 barns:[{id:1,name:'Merkez Ahır',capacity:10,occupied:6}],
 transactions:Array.from({length:18},(_,i)=>({id:i+1,tx_date:iso(-i*9),tx_type:i%2?'Gider':'Gelir',amount:i%2?3500+i*130:7600+i*230,category:i%2?'Yem':'Süt satışı'})),
 stock_items:[{id:1,name:'Arpa',amount:21,min_limit:45,unit:'kg'},{id:2,name:'Süt',amount:45,min_limit:20,unit:'litre'}],tasks:[{id:1,title:'Ahır kontrolü',due_date:iso(0),status:'Bekliyor'},{id:2,title:'Yem alımı',due_date:iso(-1),status:'Bekliyor'}]}:k==='auth/session'?{authenticated:true,user:{username:'Demo'},ok:true}:k==='weather'?{ok:false,error:'Demo • Hava durumu kapalı'}:Promise.reject(new Error('Tanıtım modunda kayıt ve sunucu işlemleri kapalı.'))
