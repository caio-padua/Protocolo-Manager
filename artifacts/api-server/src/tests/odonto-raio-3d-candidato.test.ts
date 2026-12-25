/**
 * Raio 3D v3.1 (Gemini v3 + guarda conservadora ChatGPT): CANDIDATO isolado, só teste unitário. NÃO é medição anatômica nem libera peça.
 * Casos do conjunto ampliado de terceiros, reexecutados aqui no vitest. Não ligado ao fluxo real.
 */
import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { medirEspessuraPorRaio as medir, FIXTURES_RAIO_ESPESSURA as fix } from "../lib/odonto-ia/espessura-raio-3d";
describe("determinístico: espessura-raio-3d v3.1 (candidato isolado)", () => {
const tri=(y:number)=>[[-5,y,-5],[5,y,-5],[0,y,5]] as const;
const R=(q:any)=>medir(q.origem,q.direcao,q.externa);
const approx=(r:any,v:number)=>{assert.equal(r.status,"medido");assert(Math.abs(r.distanciaMm-v)<1e-8)};
it("plano 0,4mm em ponto interior",()=>approx(medir([0,0,0],[0,1,0],[tri(.4)]),.4));
it("triângulos da fixture plana: ponto em aresta deve abster ou medir sem ambiguidade; jamais valor errado",()=>{let r=R(fix.plana04Mm);if(r.status==="medido") approx(r,.4);else assert.equal(r.motivo,"GRAZING_OU_ARESTA_AMBIGUA")});
it("sem cruzamento, superfície atrás e direção inválida",()=>{assert.equal(medir([0,0,0],[0,1,0],[]).status,"abster");assert.equal(R(fix.superficieInvertida).status,"abster");assert.equal(medir([0,0,0],[0,0,0],[tri(.4)]).status,"abster")});
it("dois cruzamentos próximos abstêm",()=>assert.equal(R(fix.duasIntersecoes).status,"abster"));
it("cruzamentos separados: distância da primeira face, em qualquer ordem",()=>{approx(medir([0,0,0],[0,1,0],[tri(.8),tri(.4)]),.4);approx(medir([0,0,0],[0,1,0],[tri(.4),tri(.8)]),.4)});
it("raio oblíquo mede distância 3D, não diferença de Y",()=>approx(medir([0,0,0],[.6,.8,0],[tri(.4)]),.5));
it("cruzamento mais próximo sobre aresta e hit posterior: abster, não medir longe",()=>{const r=medir([0,0,0],[0,1,0],[...fix.plana04Mm.externa,tri(.8)]);assert.equal(r.status,"abster")});
it("tolerância inválida não gera medição",()=>{for(const v of [NaN,-1,Infinity]) assert.equal(medir([0,0,0],[0,1,0],[tri(.4)],{epsBorda:v}).status,"abster")});
it("degenerado e não finito",()=>{assert.equal(medir([0,0,0],[0,1,0],[[[0,1,0],[1,1,1],[2,1,2]]]).status,"abster");assert.equal(medir([0,0,0],[0,1,0],[[[0,NaN,0],[1,1,1],[2,1,2]]]).status,"abster")});
it("borda posterior não invalida hit anterior",()=>{approx(medir([0,0,0],[0,1,0],[tri(.3),...fix.plana04Mm.externa]),.3)});
it("interior de plano triangulado fora da diagonal",()=>{approx(medir([1,0,0],[0,1,0],fix.plana04Mm.externa),.4)});
it("perto de tMin: não mascarar cruzamento anterior",()=>assert.equal(medir([0,0,0],[0,1,0],[tri(.000001),tri(.4)]).status,"abster"));
it("coplanar antes de hit interior",()=>assert.equal(medir([0,0,0],[0,1,0],[[[0,.1,-1],[0,.1,1],[0,.3,0]],tri(.4)]).status,"abster"));
it("face paralela distante não invalida espessura",()=>approx(medir([0,0,0],[0,1,0],[[[1,.1,-1],[1,.1,1],[1,.3,0]],tri(.4)]),.4));
it("raio quase paralelo com cruzamento positivo antes do hit posterior",()=>{const d=[.00005,Math.sqrt(1-.00005**2),0] as const;const r=medir([0,0,0],d,[[[.00001,.1,-1],[.00001,.1,1],[.00001,.3,0]],tri(.4)]);assert.equal(r.status,"abster")});
it("coplanar que cruza origem, com vértice positivo distante",()=>{let r=medir([0,0,0],[0,1,0],[[[0,-1,-2],[0,1,-2],[0,1,2]],tri(.4)]);assert.equal(r.status,"abster")});
it("quase paralelo fora da AABB não invalida hit",()=>{const d=[.00005,Math.sqrt(1-.00005**2),0] as const;const r=medir([0,0,0],d,[[[.00001,.1,2],[.00001,.1,3],[.00001,.3,3]],tri(.4)]);approx(r,.4/d[1])});

});
