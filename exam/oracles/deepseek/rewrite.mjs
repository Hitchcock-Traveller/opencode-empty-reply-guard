const sanitizeGetDesc=Object.getOwnPropertyDescriptor,sanitizeOwnKeys=Reflect.ownKeys,sanitizeIsArray=Array.isArray,sanitizeString=String,sanitizeNumber=Number,sanitizeObjectIs=Object.is,sanitizeNumberIsNaN=Number.isNaN,sanitizeHasOwn=Object.prototype.hasOwnProperty,sanitizeSplice=Array.prototype.splice;
const sanitizeHas=(o,k)=>sanitizeHasOwn.call(o,k);
const sanitizeIsIndexKey=k=>typeof k==='string'&&k!==''&&sanitizeString(sanitizeNumber(k))===k&&sanitizeNumber(k)>=0&&sanitizeNumber(k)<=4294967294;
const sanitizeThrown=e=>[typeof e?.name==='string'?e.name:typeof e,typeof e?.message==='string'?e.message:''];

function sanitizeValue(v,seen){
  if(v===null)return ['null'];
  const t=typeof v;
  if(t==='undefined'||t==='function'||t==='symbol')return [t];
  if(t==='string'||t==='boolean')return [t,v];
  if(t==='number')return ['number',sanitizeNumberIsNaN(v)?'NaN':sanitizeObjectIs(v,-0)?'-0':sanitizeString(v)];
  if(t==='bigint')return ['bigint',sanitizeString(v)];
  if(t==='object'){
    const j=seen.indexOf(v);
    if(j!==-1)return ['cycle',j];
    const next=seen.concat(v);
    try{
      if(sanitizeIsArray(v)){
        const items=[];for(let i=0;i<v.length;i++)items.push(sanitizeHas(v,i)?sanitizeEntry(sanitizeString(i),v,i,next):['hole']);
        const rest=sanitizeOwnKeys(v).filter(k=>k!=='length'&&!sanitizeIsIndexKey(k)).map(k=>sanitizeEntry(sanitizeKey(k),v,k,next)).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
        return ['array',v.length,items,rest];
      }
      const es=sanitizeOwnKeys(v).map(k=>sanitizeEntry(sanitizeKey(k),v,k,next)).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
      return ['object',es];
    }catch{return ['unknown'];}
  }
}
function sanitizeKey(k){return typeof k==='string'?k:sanitizeString(k);}
function sanitizeEntry(keyStr,holder,key,seen){
  const desc=sanitizeGetDesc(holder,key);
  let enumerable=false,kind='unknown',read;
  if(desc){
    enumerable=!!desc.enumerable;
    const g=typeof desc.get==='function',s=typeof desc.set==='function';
    if('value' in desc){kind='data';read=sanitizeValue(desc.value,seen);}
    else if(g||s){kind=g?(s?'accessor:get,set':'accessor:get'):'accessor:set';if(g){try{read=sanitizeValue(desc.get.call(holder),seen);}catch(e){read=['throws',...sanitizeThrown(e)];}}else read=['undefined'];}
  }
  return [keyStr,enumerable,kind,read];
}
function sanitizeEqual(a,b){
  if(a===b)return true;
  if(!sanitizeIsArray(a)||!sanitizeIsArray(b)||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(!sanitizeEqual(a[i],b[i]))return false;
  return true;
}
function sanitizeNonAtomic(array,kind,index,thunk){
  const before=sanitizeValue(array,[]);
  try{return thunk();}
  catch(e){
    const after=sanitizeValue(array,[]);
    if(!sanitizeEqual(before,after))nonAtomicFailures.push({array:kind,index,name:typeof e?.name==='string'?e.name:typeof e});
    return false;
  }
}
export const nonAtomicFailures=[];
export function sanitizeApplyDecision(messages,index,decision){
  if(!sanitizeIsArray(messages)||!decision)return false;
  try{
    if(decision.action==='remove'){
      if(index<0||index>=messages.length)return false;
      return sanitizeNonAtomic(messages,'messages',index,()=>{sanitizeSplice.call(messages,index,1);return true;});
    }
    if(decision.action==='trim'){
      if(index<0||index>=messages.length)return false;
      const parts=decision.parts,retained=decision.retainedParts;
      if(!sanitizeIsArray(parts)||!sanitizeIsArray(retained))return false;
      sanitizeNonAtomic(parts,'parts',index,()=>{sanitizeSplice.call(parts,0,parts.length,...retained);return false;});
      return false;
    }
    return false;
  }catch{return false;}
}
