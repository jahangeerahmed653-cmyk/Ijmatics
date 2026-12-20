(function(){
  const $=id=>document.getElementById(id);
  const letters=['A','B','C','D']; let detected=[];
  function status(msg){$('omr-status').textContent=msg;}
  function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function makeSheet(count){
    const cols=count===180?3:2, rows=Math.ceil(count/cols);
    let cells=''; for(let q=1;q<=count;q++){cells+='<div class="q"><b>'+q+'</b>'+letters.map(a=>'<span class="bubble">'+a+'</span>').join('')+'</div>';}
    const page='<div id="omr-print-sheet" style="display:none;font-family:Arial;color:#111;background:#fff;padding:12mm;width:186mm;min-height:273mm;box-sizing:border-box"><div style="display:flex;justify-content:space-between"><h2>IJMATICS OMR ANSWER SHEET</h2><b>CODE: IJ-'+count+'</b></div><p>Name: __________________________ Test: __________________________</p><p>Fill one circle completely using a dark pen. Keep the sheet flat and all four corner markers visible.</p><div class="markers"><i></i><i></i><i></i><i></i></div><div class="qgrid">'+cells+'</div><p style="font-size:10px">Layout: '+count+' questions · A–D · Use only this matching sheet for scanning.</p></div>';
    let old=$('omr-print-sheet'); if(old)old.remove(); document.body.insertAdjacentHTML('beforeend',page);
    const st=document.createElement('style');st.id='omr-sheet-style';st.textContent='@media print{@page{size:A4 portrait;margin:0}body{margin:0}body>*:not(#omr-print-sheet){display:none!important}#omr-print-sheet{display:block!important;position:absolute;inset:0}.qgrid{display:grid;grid-template-columns:repeat('+cols+',1fr);grid-auto-flow:column;grid-template-rows:repeat('+rows+', '+(count===180?'3.6mm':'4.2mm')+');gap:0 5mm;margin-top:7mm}.q{display:flex;align-items:center;gap:3mm;font-size:9pt;border-bottom:.2mm solid #ddd}.q b{width:8mm}.bubble{width:3.4mm;height:3.4mm;border:1px solid #111;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:6pt}.markers{position:absolute;top:8mm;left:8mm;right:8mm;bottom:8mm;pointer-events:none}.markers i{position:absolute;width:6mm;height:6mm;background:#000}.markers i:nth-child(1){top:0;left:0}.markers i:nth-child(2){top:0;right:0}.markers i:nth-child(3){bottom:0;left:0}.markers i:nth-child(4){bottom:0;right:0}}';
    document.getElementById('omr-sheet-style')?.remove();document.head.appendChild(st);window.print();
  }
  async function readFile(file){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=URL.createObjectURL(file);});}
  async function scanImage(file,count,offset){
    const img=await readFile(file), canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;ctx.drawImage(img,0,0);
    const w=canvas.width,h=canvas.height,cols=count===180?3:2,rows=Math.ceil(count/cols),results=[];
    if(w<900||h<900)throw new Error('Image resolution is too low. Use a clear photo at least 1600 px wide.');
    const left=w*.057, right=w*.943, top=h*.15, bottom=h*(count===180?.88:.86), colW=(right-left)/cols, rowH=(bottom-top)/rows;
    for(let q=0;q<count;q++){const col=Math.floor(q/rows),row=q%rows,answers=[];
      for(let a=0;a<4;a++){const first=count===180?.205:.14, step=count===180?.103:.071;const cx=left+col*colW+colW*(first+a*step),cy=top+row*rowH+rowH*.5;let dark=0,total=0;
        for(let yy=-5;yy<=5;yy++)for(let xx=-5;xx<=5;xx++){const p=ctx.getImageData(Math.max(0,Math.round(cx+xx)),Math.max(0,Math.round(cy+yy)),1,1).data;const lum=(p[0]+p[1]+p[2])/3;if(lum<105)dark++;total++;}
        answers.push(dark/total);}
      const sorted=answers.map((v,i)=>({v,i})).sort((a,b)=>b.v-a.v), best=sorted[0], second=sorted[1];
      const value=best.v>.30&&best.v-second.v>.08?letters[best.i]:'';results.push({number:offset+q+1,value,uncertain:!value||best.v-second.v<.13});
    } return results;
  }
  function render(){const host=$('omr-answer-grid');host.innerHTML='';detected.forEach((r,i)=>{const div=document.createElement('label');div.className='omr-answer'+(r.uncertain?' uncertain':'');div.innerHTML='<b>Q'+r.number+'</b>';const select=document.createElement('select');select.innerHTML='<option value="">Blank / ?</option>'+letters.map(a=>'<option>'+a+'</option>').join('');select.value=r.value;select.onchange=()=>{detected[i].value=select.value;detected[i].uncertain=!select.value;div.classList.toggle('uncertain',!select.value);};div.append(select);host.append(div);});$('omr-summary').textContent=detected.filter(x=>x.value).length+' answers detected · '+detected.filter(x=>x.uncertain).length+' need review.';$('omr-review').classList.remove('hidden');}
  function preview(){const host=$('omr-previews');host.innerHTML='';['omr-page1','omr-page2'].forEach(id=>{const f=$(id).files[0];if(f){const img=document.createElement('img');img.alt='Selected OMR page';img.src=URL.createObjectURL(f);host.append(img);}});}
  document.addEventListener('DOMContentLoaded',()=>{if(!$('omr-scan'))return;['omr-page1','omr-page2'].forEach(id=>$(id).addEventListener('change',preview));
    $('omr-print-template').onclick=()=>makeSheet(Number($('omr-layout').value));
    $('omr-scan').onclick=async()=>{const count=Number($('omr-layout').value),f1=$('omr-page1').files[0],f2=$('omr-page2').files[0];if(!f1){status('Upload or take a photo of page 1 first.');return;}if(f1.size>10*1024*1024||(f2&&f2.size>10*1024*1024)){status('Each photo must be 10 MB or smaller.');return;}try{status('Reading bubbles…');$('omr-scan').disabled=true;detected=await scanImage(f1,count,0);render();status('Scan complete. Review every answer before using the result.');}catch(e){status(e.message+' You can still enter answers manually in the review grid.');}finally{$('omr-scan').disabled=false;}};
    $('omr-grade').onclick=()=>{const key=($('omr-key').value||'').toUpperCase().replace(/[^ABCD]/g,'').split('');if(key.length!==detected.length){$('omr-diagnostic').textContent='Enter exactly '+detected.length+' answers in the answer key (A–D).';$('omr-diagnostic').classList.remove('hidden');return;}let correct=0,wrong=0,blank=0;detected.forEach((r,i)=>{if(!r.value)blank++;else if(r.value===key[i])correct++;else wrong++;});$('omr-diagnostic').textContent='Score: '+correct+'/'+detected.length+' ('+(100*correct/detected.length).toFixed(1)+'%). Correct: '+correct+' · Incorrect: '+wrong+' · Blank/unclear: '+blank+'.';$('omr-diagnostic').classList.remove('hidden');};
    $('omr-export').onclick=()=>{const key=($('omr-key').value||'').toUpperCase().replace(/[^ABCD]/g,'').split('');const lines=['Question,Detected,Correct,Status',...detected.map(r=>{const k=key[r.number-1]||'';return [r.number,r.value,k,k?(r.value===k?'Correct':'Incorrect'):'Not graded'].join(',')})];const blob=new Blob([lines.join('\n')],{type:'text/csv'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ijmatics-omr-answers.csv';a.click();URL.revokeObjectURL(url);};
    $('omr-clear').onclick=()=>{detected=[];$('omr-review').classList.add('hidden');status('Scan cleared.');};
  });
})();