export function counts(text) {
  const result = {};
  const clean=text.replace(/\x1b\[[0-9;]*m/g,'').replaceAll('ΓÇö','—').replaceAll('\\','/');
  for (const part of clean.split('stderr | ').slice(1)) {
    const block=part.replace(/\s+/g,' ');
    const name=block.split(/\[20\d\d-/)[0].trim();
    for(const [,op] of block.matchAll(/maximum of 1000 expressions to evaluate has been reached\. for '(\w+)'/g)){
      const key=name+' / '+op;
      result[key]=(result[key]||0)+1;
    }
  }
  const hits=clean.replace(/\s+/g,' ').match(/maximum of 1000 expressions/g)?.length??0;
  if(hits!==Object.values(result).reduce((a,b)=>a+b,0))throw Error('Unclassified diagnostics. Review raw output.');
  return result;
}
