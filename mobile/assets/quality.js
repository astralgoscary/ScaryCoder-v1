(function(root){
 'use strict'
 function normalize(language,code){
  const changes=[]
  if(language==='Java'&&/(^|[^\w.])Arrays\s*\./m.test(code)&&
     !/^\s*import\s+(?:java\.util\.(?:Arrays|\*)|[\w.]+\.Arrays)\s*;/m.test(code)&&
     !/\b(?:class|interface|enum|record)\s+Arrays\b/.test(code)){
   const pkg=/^\s*package\s+[\w.]+\s*;/m.exec(code)
   if(pkg){const at=pkg.index+pkg[0].length;code=code.slice(0,at)+'\nimport java.util.Arrays;\n'+code.slice(at)}
   else code='import java.util.Arrays;\n'+code
   changes.push('java.util.Arrays')
  }
  if(language==='C++'&&!/\busing\s+(?:namespace\s+std|std::size_t)\s*;|\busing\s+size_t\b|\btypedef[^;]*\bsize_t\s*;/.test(code)){
   const updated=code.replace(/^(\s*(?:(?:for|if|while)\s*\(\s*)?)size_t(?=\s+[A-Za-z_])/gm,'$1std::size_t')
   if(updated!==code){
    code=(!/^\s*#\s*include\s*<cstddef>/m.test(code)?'#include <cstddef>\n':'')+updated
    changes.push('std::size_t')
   }
  }
  return {code,changes}
 }
 const api={normalize};if(typeof module==='object'&&module.exports)module.exports=api;else root.ScaryQuality=api
})(globalThis)
