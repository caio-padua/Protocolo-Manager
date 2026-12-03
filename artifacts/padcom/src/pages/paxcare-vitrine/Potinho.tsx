import { useId } from "react";

// Frasco de suplemento em SVG. useId evita colisao de gradiente entre varias instancias.
export function Potinho({ nome }: { nome: string; cor?: string }) {
  const id = useId().replace(/:/g, "");
  const rotulo = nome.length > 34 ? `${nome.slice(0, 32)}...` : nome;
  const linhas = rotulo.match(/.{1,13}(\s|$)/g)?.slice(0, 3).map((l) => l.trim()) ?? [rotulo];
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label={`Potinho ${nome}`} className="w-full h-full">
      <defs>
        <linearGradient id={`v${id}`} x1="0" x2="1"><stop offset="0" stopColor="#0f1d38" /><stop offset=".3" stopColor="#2a4a82" /><stop offset="1" stopColor="#0c1830" /></linearGradient>
        <linearGradient id={`t${id}`} x1="0" x2="1"><stop offset="0" stopColor="#8a6d1f" /><stop offset=".5" stopColor="#e6c75a" /><stop offset="1" stopColor="#8a6d1f" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="144" rx="38" ry="5" fill="#000" opacity=".25" />
      <rect x="30" y="8" width="60" height="22" rx="5" fill={`url(#t${id})`} />
      <rect x="26" y="28" width="68" height="112" rx="14" fill={`url(#v${id})`} stroke="#c9a24a" strokeWidth="1.5" />
      <rect x="32" y="56" width="56" height="62" rx="6" fill="#0b1830" stroke="#c9a24a" />
      <text x="60" y="48" textAnchor="middle" fontSize="7" fontWeight="800" fill="#e6c75a" letterSpacing="1.5">PAXPHARMA</text>
      {linhas.map((l, i) => (
        <text key={i} x="60" y={74 + i * 11} textAnchor="middle" fontSize="8" fontWeight="800" fill="#f4e3b0">{l.toUpperCase()}</text>
      ))}
    </svg>
  );
}
