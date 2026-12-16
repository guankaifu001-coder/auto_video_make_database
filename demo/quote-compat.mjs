// Narrow local repair: one complete string-valued property per line.
// Only insert escapes; never add/delete keys, words, delimiters or timestamps.
export function escapeLineValueQuotes(raw){
 let count=0;
 const text=String(raw).split('\n').map(line=>{
  const match=line.match(/^(\s*"(?:[^"\\]|\\.)*"\s*:\s*")(.*)("\s*,?\s*)$/);
  if(!match)return line;
  const [,prefix,body,suffix]=match;let repaired='',escaped=false,local=0;
  // Multiple inline properties/JSON-looking fragments have ambiguous boundaries.
  // Leave them to explicit format repair rather than swallowing a neighbouring key.
  if(/"\s*,\s*"(?:[^"\\]|\\.)*"\s*:|"\s*:\s*/.test(body))return line;
  for(const ch of body){
   if(escaped){repaired+=ch;escaped=false;continue;}
   if(ch==='\\'){repaired+=ch;escaped=true;continue;}
   if(ch==='"'){repaired+='\\"';local++;}else repaired+=ch;
  }
  if(escaped||local%2!==0)return line; // Unpaired quotes or unfinished escapes are ambiguous.
  count+=local;return prefix+repaired+suffix;
 }).join('\n');
 return {text,count};
}
