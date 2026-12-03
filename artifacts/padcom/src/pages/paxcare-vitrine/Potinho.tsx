import { useId } from "react";

// Frasco de suplemento em SVG. useId evita colisao de gradiente entre varias instancias.
export function Potinho({ nome, cor }: { nome: string; cor: string }) {
  const id = useId().replace(/:/g, "");
  const rotulo = nome.length > 34 ? `${nome.slice(0, 32)}...` : nome;
  const linhas = rotulo.match(/.{1,13}(\s|$)/g)?.slice(0, 3).map((l) => l.trim()) ?? [rotulo];
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label={`Potinho ${nome}`} className="w-full h-full">
      <defs>
        <linearGradient id={`v${id}`} x1="0" x2="1"><stop offset="0" stopColor={cor} stopOpacity=".55" /><stop offset=".35" stopColor="#fff" stopOpacity=".35" /><stop offset="1" stopColor={cor} stopOpacity=".8" /></linearGradient>
        <linearGradient id={`t${id}`} x1="0" x2="1"><stop offset="0" stopColor="#8a6d1f" /><stop offset=".5" stopColor="#e6c75a" /><stop offset="1" stopColor="#8a6d1f" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="144" rx="38" ry="5" fill="#000" opacity=".25" />
      <rect x="30" y="8" width="60" height="22" rx="5" fill={`url(#t${id})`} />
      <rect x="26" y="28" width="68" height="112" rx="14" fill={`url(#v${id})`} stroke={cor} strokeWidth="1.5" />
      <rect x="32" y="56" width="56" height="62" rx="6" fill="#fffdf7" stroke="#c9a24a" />
      <text x="60" y="48" textAnchor="middle" fontSize="7" fontWeight="800" fill="#0d1b33" letterSpacing="1.5">PAXCARE</text>
      {linhas.map((l, i) => (
        <text key={i} x="60" y={74 + i * 11} textAnchor="middle" fontSize="8" fontWeight="800" fill="#0d1b33">{l.toUpperCase()}</text>
      ))}
    </svg>
  );
}
