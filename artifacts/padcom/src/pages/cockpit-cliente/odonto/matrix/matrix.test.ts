import { describe, expect, it } from "vitest";
import { gerarArcadaSintetica, malhaDaArcada } from "../prototipo/arcadaSintetica";
import { compilarScan } from "../coroa/scanParaLente";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";

describe("MATRIX • fonte e separação de estudo",()=>{
  for(const lado of ["superior","inferior"] as const){
    it(lado + " • confrontar numeração com todas as peças de referência",()=>{
      const fixture=gerarArcadaSintetica();
      const sc=compilarScan(malhaDaArcada(fixture,lado),lado==="superior"?"upper":"lower");
      const esperado=fixture.dentes.filter(d=>d.arcada===lado).map(d=>d.fdi).sort();
      const recebido=sc.compilacao.parts.map(p=>p.label).filter(n=>n>1).sort();
      sc.scan.geometry.dispose();
      // Teste em vermelho por desenho até explicar a divergência. Não ajustar o esperado ao motor.
      expect(recebido).toEqual(esperado);
    });
    it(lado + " • conserva cada face, sem substituir desconhecidos por gengiva",()=>{
      const entrada=malhaDaArcada(gerarArcadaSintetica(),lado);
      const antes=entrada.slice();
      const {compilacao:r,scan}=compilarScan(entrada,lado==="superior"?"upper":"lower");
      const ids=r.parts.flatMap(p=>Array.from(p.faces));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length+r.discarded).toBe(entrada.length/9);
      expect(r.parts.some(p=>p.label===GINGIVA)).toBe(true);
      const verdade=gerarArcadaSintetica().dentes.filter(d=>d.arcada===lado).map(d=>d.fdi);
      const detectados=r.parts.filter(p=>p.label>1).map(p=>p.label);
      expect(detectados.length).toBeGreaterThan(0);
      expect(detectados.every(f=>verdade.includes(f))).toBe(true);
      console.info("Confronto FDI (nenhum aceite anatômico implícito)",{
        lado, previstos:verdade.length, detectados:detectados.length,
        ausentes:verdade.filter(id=>!detectados.includes(id)), semClasse:r.parts.find(p=>p.label===0)?.faces.length??0
      });
      for(const p of r.parts) {
        const i=p.faces[0]!;
        expect(Array.from(p.positions.slice(0,9))).toEqual(Array.from(antes.slice(i*9,i*9+9)));
      }
      expect(entrada).toEqual(antes);
      scan.geometry.dispose();
    });
  }
});
