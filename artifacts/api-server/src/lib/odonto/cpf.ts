// Importado de caio-padua/DRESTEVES@17f0e42d (src/lib). Logica pura, sem navegador. Nao editar a regra aqui sem registrar a divergencia.
export function cpfDigits(value: string): string {
  return value.replaceAll(/\D/gu, "").slice(0, 11);
}

export function formatCpf(value: string): string {
  const d = cpfDigits(value);
  return d.replace(/^(\d{3})(\d)/u, "$1.$2").replace(/^(\d{3}\.\d{3})(\d)/u, "$1.$2").replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/u, "$1-$2");
}

function checkDigit(digits: string, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i += 1) {
    sum += Number(digits[i]) * (length + 1 - i);
  }
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
}

export function isValidCpf(value: string): boolean {
  const d = cpfDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/u.test(d)) {
    return false;
  }
  return checkDigit(d, 9) === Number(d[9]) && checkDigit(d, 10) === Number(d[10]);
}
