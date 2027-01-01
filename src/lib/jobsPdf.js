import { jsPDF } from 'jspdf';
import { TASK_KINDS, taskOutlook } from '../data/jobs2027.js';
import { JOB_SOURCES, WORK_CONTEXTS, CAREER_STAGES } from '../data/jobs2027Market.js';

const clean = text => String(text).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/→/g, 'to');
const ink = '#30213f', purple = '#7041b7', muted = '#706379';
export function createJobsPdf({role,tasks,market,context,stage,goal,advice,plan}) {
  const doc = new jsPDF({unit:'mm',format:'a4',compress:true});
  doc.setProperties({title:`${role.title} - Career field guide`,author:'Paralox Media',subject:'Jobs 2027 personalised career consultation'});
  let y=20;
  const text=(value,x,top,width=174,size=10,color=ink,bold=false) => {
    doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(color);
    const lines=doc.splitTextToSize(clean(value),width);
    doc.text(lines,x,top,{lineHeightFactor:1.4});
    return top+lines.length*size*.3528*1.4;
  };
  const line=top=>{doc.setDrawColor('#ded6e6');doc.line(18,top,192,top);};
  const header=label=>{text('PARALOX',18,18,80,13,ink,true);text(label,115,18,77,8,muted);line(24);y=36;};
  const footer=n=>{line(280);text('JOBS 2027 / YOUR CAREER FIELD GUIDE',18,286,140,7,muted);text(`${n} / 3`,179,286,15,7,muted);};
  const para=(label,value)=>{y=text(label,18,y,174,12,ink,true)+3;y=text(value,18,y)+7;};
  const marketName=market==='lk'?'Sri Lanka':'Global';
  header('CAREER INTELLIGENCE / 2027');
  text('YOUR NEXT CHAPTER',18,37,174,8,purple,true);
  text('Your work.\nYour next move.',18,53,174,31,ink,true);
  doc.setFillColor(ink);doc.roundedRect(18,88,174,46,3,3,'F');
  text(`${marketName.toUpperCase()} / ${role.field.toUpperCase()}`,25,98,160,8,'#dac4f1',true);
  text(role.title,25,110,160,20,'#ffffff',true);
  text(taskOutlook(tasks),25,127,160,9,'#e4d8ee');
  const meta=[['WORK CONTEXT',WORK_CONTEXTS[context].label],['CAREER STAGE',CAREER_STAGES[stage].label],['YOUR FOCUS',goal==='adapt'?'Grow in my current role':'Explore a career change'],['RESEARCH REVIEWED','2 January 2027']];
  meta.forEach(([label,value],i)=>{const x=i%2?109:18,top=145+Math.floor(i/2)*21;text(label,x,top,82,7,muted,true);text(value,x,top+6,82,9,ink,true);});
  text('Your selected task landscape',18,192,174,13,ink,true);
  const colors=['#eee5f7','#e6eef7','#e4f1e8'];
  Object.entries(TASK_KINDS).forEach(([key,info],i)=>{
    const x=18+i*59,items=tasks.filter(t=>t.kind===key);
    doc.setFillColor(colors[i]);doc.roundedRect(x,199,56,62,2,2,'F');
    text(items.length,x+5,210,46,19,ink,true);text(info.label,x+5,218,46,9,ink,true);
    let top=226;
    for(const item of items) top=text(`- ${item.name}`,x+5,top,46,7)+2;
    if(!items.length)text('No selected tasks.',x+5,226,46,7,muted);
  });
  text('Counts describe selected tasks, not working hours or job-loss probabilities. Editorial planning guidance, not an employment forecast.',18,267,174,7,muted);footer(1);

  doc.addPage();header('YOUR CONSULTATION');
  text(`${marketName.toUpperCase()} / YOUR POSITION`,18,y,174,8,purple,true);y+=10;
  y=text(advice.heading,18,y,174,23,ink,true)+7;
  y=text(advice.outlook,18,y,174,12,purple)+10;
  para('How you deliver value',advice.context);
  const actionLines=doc.splitTextToSize(clean(advice.action),160);
  const actionHeight=22+actionLines.length*5;
  doc.setFillColor('#eee5f7');doc.roundedRect(18,y-3,174,actionHeight,2,2,'F');
  text('Your practical next move',25,y+5,160,12,ink,true);
  text(advice.action,25,y+14,160,10);y+=actionHeight+10;
  para('At your career stage',advice.stage);
  const columnsTop=y;
  text('Build these capabilities',18,y,83,12,ink,true);y+=10;
  role.skills.forEach((s,i)=>{y=text(`0${i+1}  ${s}`,18,y,83,10)+5;});
  let right=text('Explore adjacent roles',109,columnsTop,83,12,ink,true)+5;
  role.adjacent.forEach(s=>{right=text(`- ${s}`,109,right,83,10)+4;});
  text('Check local demand, entry requirements and training costs. These are possible directions, not guaranteed jobs.',109,right+3,83,8,muted);footer(2);

  doc.addPage();header('YOUR ACTION ROADMAP');
  text('TURN INSIGHT INTO PROGRESS',18,y,174,8,purple,true);y+=13;
  y=text('One month. Four practical moves.',18,y,174,24,ink,true)+12;
  plan.forEach((p,i)=>{line(y-5);text(`WEEK 0${i+1}`,18,y+2,27,9,purple,true);y=text(p.replace(/^Week \d+: /,''),51,y+2,141,10)+10;});
  y+=2;y=text('Sources & reading notes',18,y,174,13,ink,true)+6;
  JOB_SOURCES.forEach(s=>{
    y=text(s.title,18,y,174,9,purple,true)+1;
    doc.link(18,y-6,174,6,{url:s.url});
    y=text(s.scope,18,y,174,8,muted)+4;
  });
  y=text('Source titles link to the original publications. WEF describes employer expectations through 2032. Anthropic measures Claude usage. EDB and SLASSCOM provide industry context. Sri Lankan recommendations are Paralox interpretation, not a national forecast. No live salary or vacancy data is used; sources do not endorse this tool.',18,y+3,174,8,muted)+7;
  if(y>277) throw new Error('The career report exceeded its page layout.');
  footer(3);
  return doc;
}
export function downloadJobsPdf(data) {
  const doc=createJobsPdf(data);
  doc.save(`paralox-career-guide-${data.market}-${data.role.id}.pdf`);
}
