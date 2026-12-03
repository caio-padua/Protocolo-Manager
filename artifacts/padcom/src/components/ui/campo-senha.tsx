import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Campo de senha com olhinho para mostrar ou esconder o que foi digitado. */
export function CampoSenha({ value, onChange, placeholder, ariaLabel }: { value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel?: string }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative">
      <Input className="field-engraved pr-11" type={ver ? "text" : "password"} autoComplete="new-password" value={value}
        onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={ariaLabel} />
      <button type="button" onClick={() => setVer((v) => !v)} aria-pressed={ver} aria-label={ver ? "Esconder a senha" : "Mostrar a senha"}
        title={ver ? "Esconder a senha" : "Mostrar a senha"}
        className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-primary">
        {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
