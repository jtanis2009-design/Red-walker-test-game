// Balance check: node tools/sim.js 400   (plays whole games with only computer players)
const G=require('../public/js/core.js');const n=+process.argv[2]||200;
for(const total of [15,12,9,6]) for(const diff of ['normal','nightmare']){let hw=0,rd=0,claims=0,hits=0;for(let i=0;i<n;i++){const g=new G({seed:i*7919+total,set:{total,diff,day:90}});g.solo=i%2==0;let t=0;g.start(0);while(g.phase!=='end'&&t<4e6){t+=300;g.tick(t);}if(g.phase!=='end')throw Error('never ended');hw+=g.over==='humans';rd+=g.round;JSON.stringify(G.from(JSON.parse(JSON.stringify(g))).view(null,t));hits+=g.hist.filter(h=>h.lit&&h.lit.some(x=>x.hit)).length}
console.log(total,diff,'humans win',(100*hw/n).toFixed(0)+'%','rounds',(rd/n).toFixed(1),'torch hits/game',(hits/n).toFixed(2))}
