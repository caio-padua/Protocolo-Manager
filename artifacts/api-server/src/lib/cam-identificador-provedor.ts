/** Identificador devolvido pelo transporte; simulação nunca constitui aceite real. */
export function identificadorProvedor(
  r:{messageId?:number|string;providerId?:string|null;mock?:boolean},
  canal:"telegram"|"whatsapp"="telegram",
):string|null {
  if(r.mock)return null;
  const bruto=r.providerId??r.messageId;
  if(typeof bruto==="number")return Number.isSafeInteger(bruto)&&bruto>0?String(bruto):null;
  if(typeof bruto!=="string"||bruto.length>256||/^(null|undefined|nan)$/i.test(bruto))return null;
  return (canal==="whatsapp"?/^[A-Za-z0-9_.:-]+$/.test(bruto):
    /^[1-9]\d*$/.test(bruto)&&Number.isSafeInteger(Number(bruto)))?bruto:null;
}
