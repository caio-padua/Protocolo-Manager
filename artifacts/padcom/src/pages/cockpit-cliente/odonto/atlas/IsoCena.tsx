// Vista isolada em milímetros: o implante real (corpo, conexão, parafuso, pilar), a coroa original do dente e a lente, sem osso.
import { useMemo } from "react";
import { DoubleSide, Plane, Vector3, type Object3D } from "three";
import { PalcoBase } from "../looper/PalcoBase";
import type { LuzParams } from "../looper/looperModelo";
import { eixoDoImplante, plataformaDe, PLATAFORMA_ABAIXO_DA_JUNCAO_MM, quadroDe, type ProjetoAtlas } from "./implantes";
import { geometriaDe, ImplanteLocal, LenteMesh, malhaDoDente, paraLocalMm, type Partes } from "./ProjetoPecas";

export function IsoCena({ cena, proj, fdi, partes, luz, aoLuz }: { cena: Object3D; proj: ProjetoAtlas; fdi: number | null; partes: Partes; luz: LuzParams; aoLuz: (l: LuzParams) => void }) {
  const alvo = fdi && (proj.implantes[fdi] || proj.lentes[fdi]) ? fdi : Number(Object.keys(proj.implantes)[0] ?? Object.keys(proj.lentes)[0] ?? 0);
  const imp = proj.implantes[alvo], len = proj.lentes[alvo];
  const dados = useMemo(() => {
    const q = quadroDe(alvo); const d = alvo ? malhaDoDente(cena, alvo) : null; if (!q || !d) return null;
    const i = imp; const p = i ? plataformaDe(alvo, i)! : q.origem; const e = i ? eixoDoImplante(alvo, i)! : q.eixo;
    const M = paraLocalMm(p, e, q.mesial); return { d, M, q, junta: i ? PLATAFORMA_ABAIXO_DA_JUNCAO_MM + i.profundidadeMm + i.ajuste.yMm : 0 };
  }, [cena, alvo, imp]);
  const coroa = useMemo(() => (dados && partes.coroa ? geometriaDe(dados.d, dados.M) : null), [dados, partes.coroa]);
  if (!dados) return <div className="flex flex-1 items-center justify-center p-4 text-center text-xs font-bold" data-testid="iso-vazio">Coloque um implante ou uma lente num dente (ou use "Ver implante e lente") para ver a peça isolada.</div>;
  const corte = new Plane(new Vector3(0, 1, 0), 0);
  corte.constant = -dados.junta; // coroa original: só acima da junção (a raiz foi substituída pelo implante)
  return (
    <div className="min-w-0 flex-1" data-testid="atlas-vista-isolada">
      <PalcoBase id="iso" rotulo={`Peça isolada — dente ${alvo}`} testid="atlas-iso-palco" luz={luz} aoLuz={aoLuz} semBounds baseY={-14} camera={{ position: [0, 4, 42], fov: 35 }}
        dentroBounds={<>
          {imp && <ImplanteLocal fdi={alvo} i={imp} partes={partes} />}
          {coroa && <mesh geometry={coroa} name="coroa-original"><meshPhysicalMaterial color="#f1ece0" roughness={0.3} clearcoat={0.6} side={DoubleSide} clippingPlanes={imp ? [corte] : []} /></mesh>}
          {len && len.modo !== "sem" && <LenteMesh dente={dados.d} fdi={alvo} p={len} M={dados.M} />}
        </>} />
    </div>
  );
}
