import { describe, expect, it } from "vitest";
import { gerarArcadaSintetica, malhaDaArcada } from "../prototipo/arcadaSintetica";
import { compilarScan } from "../coroa/scanParaLente";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";

describe("MATRIX • fonte e separação de estudo",()=>{
  for(const lado of ["superior","inferior"] as const){
    it(lado + " • conserva cada face, sem substituir desconhecidos por gengiva",()=>{
      const entrada=malhaDaArcada(gerarArcadaSintetica(),lado);
      const antes=entrada.slice();
      const {compilacao:r,scan}=compilarScan(entrada,lado==="superior"?"upper":"lower");
      const ids=r.parts.flatMap(p=>Array.from(p.faces));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length+r.discarded).toBe(entrada.length/9);
      expect(r.parts.some(p=>p.label===GINGIVA)).toBe(true);
      expect(r.parts.some(p=>p.label===0)).toBe(true);
      expect(r.parts.filter(p=>p.label>1)).toHaveLength(14);
      for(const p of r.parts) {
        const i=p.faces[0]!;
        expect(Array.from(p.positions.slice(0,9))).toEqual(Array.from(antes.slice(i*9,i*9+9)));
      }
      expect(entrada).toEqual(antes);
      scan.geometry.dispose();
    });
  }
});
