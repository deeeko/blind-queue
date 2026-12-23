"""Builds the generated LaTeX pieces and the Markdown guide from plan.py. Then run: tectonic main.tex"""
from plan import *
import re, figures
def t(s):
    s=s.replace('_','\\_').replace('&','\\&').replace('%','\\%').replace('#','\\#')
    return re.sub(r'(SEEDS=\S+ npx \S+ \S+ \S+|npx hardhat test test/\S+|npx hardhat (?:compile|test))',lambda m:'\\code{'+m[1]+'}',s)
def w(p,s): open(p,'w',encoding='utf8',newline='\n').write(s)
# ---------- LaTeX
for n,title,parts,dates,learn,chk in CURRICULUMS:
    k=sum(s['id'][0]==str(n) for s in STAGES)
    w(f'gen/curr{n}.tex',f'\\currpage{{{n}}}{{{title}}}{{Reading: {parts}. Stages: {n}.1 to {n}.{k}.}}{{{dates}}}{{{learn}}}{{{chk}}}\n')
    o=[f'\\clearpage\\phantomsection\\addcontentsline{{toc}}{{section}}{{\\protect\\numberline{{}}Stages of curriculum {n}}}{{\\sffamily\\bfseries\\fontsize{{20}}{{24}}\\selectfont Stages of curriculum {n}\\par}}\\vspace{{2pt}}Do these in order. Tick the box only when the pass condition is met.\\par']
    for s in STAGES:
        if s['id'][0]!=str(n): continue
        steps='\\par '.join(f'\\hangindent=1.3em\\hangafter=1\\noindent\\makebox[1.3em][l]{{{i}.}}'+t(x) for i,x in enumerate(s['steps'],1))
        o.append(f"\\begin{{stage}}{{{s['id']}}}{{{t(s['title'])}}}{{{t(s['owner'])}, {s['date']}}}{{{s['level']}}}\n"+''.join(f'\\sg{{{a}}}{{{b}}}\n' for a,b in [('Goal',t(s['goal'])),('Input',t(s['input'])),('Steps',steps),('Output',t(s['output'])),('Test',t(s['test'])),('Pass when','\\textbf{'+t(s['passed'])+'}')])+'\\end{stage}')
    o.append(f'\\begin{{ckpt}}{{Checkpoint {n}.}}{chk} If not, fix it before curriculum {n+1}.\\end{{ckpt}}' if n<6 else f'\\begin{{ckpt}}{{Final checkpoint.}}{chk}\\end{{ckpt}}')
    w(f'gen/stages{n}.tex','\n'.join(o))
b='\\tikz\\draw[teal,line width=.8pt,rounded corners=1pt](0,0)rectangle(7pt,7pt);'
o=['\\phantomsection\\addcontentsline{toc}{chapter}{Progress tracker}\\renewcommand{\\currname}{Progress tracker}{\\sffamily\\bfseries\\fontsize{22}{26}\\selectfont Progress tracker\\par}\\vspace{1pt}A is the contract builder, B is the app builder. Agree today who is who. The live copy of this table is in the Markdown guide, which your agent keeps up to date.\\par{\\renewcommand{\\arraystretch}{1.02}\\begin{longtable}{@{}cL{8mm}L{62mm}L{27mm}L{20mm}L{15mm}@{}}\\toprule\\hd{Done}&\\hd{Stage}&\\hd{Name}&\\hd{Who}&\\hd{When}&\\hd{Level}\\\\\\midrule\\endhead']
for n,title,parts,dates,_,_ in CURRICULUMS:
    o.append(f'\\multicolumn{{6}}{{@{{}}l}}{{\\textsf{{\\textbf{{\\color{{teal}}{n}. {title}}}}}}}\\\\')
    o+=[f"{b}&{s['id']}&{t(s['title'])}&{t(s['owner'])}&{s['date']}&{s['level']}\\\\" for s in STAGES if s['id'][0]==str(n)]
o.append('\\bottomrule\\end{longtable}}'); w('gen/tracker.tex','\n'.join(o))
c=lambda x:'\\code{'+x.replace('_','\\_').replace('--','-{}-')+'}'
cmd=lambda x:c(x) if x.startswith(('winget','brew')) else x
w('gen/tools.tex','\\begin{longtable}{@{}L{18mm}L{25mm}L{50mm}L{24mm}L{29mm}@{}}\\toprule\\hd{Tool}&\\hd{Version used, need}&\\hd{Install (Windows, then macOS)}&\\hd{Check}&\\hd{Why}\\\\\\midrule\\endhead\n'+''.join(f'{a}&{v}. \\textbf{{{r}}}&{cmd(x)}\\newline {cmd(m)}&{c(k)}&{y}\\\\\n' for a,v,r,x,m,k,y,_ in TOOLS)+'\\bottomrule\\end{longtable}')
pk=lambda P:'\\par\\smallskip\\noindent\\begin{tabular}{@{}L{66mm}L{18mm}L{62mm}@{}}\\toprule\\hd{Package}&\\hd{Version}&\\hd{Purpose}\\\\\\midrule\n'+''.join(f'{c(a)}&{v}&{y}\\\\\n' for a,v,y in P)+'\\bottomrule\\end{tabular}\\par'
w('gen/pk1.tex',pk(CONTRACT_PKGS)); w('gen/pk2.tex',pk(WEB_PKGS)); w('gen/pk3.tex',pk(PY_PKGS))
src=open('../contracts-reference/contracts/BlindQueue.sol',encoding='utf8').read()
w('gen/find.sol',src[src.index('    /// @dev Largest j in 0..J'):src.index('    /// @notice Turn one request into')].rstrip()+'\n')
# ---------- Markdown
m=lambda s:s.replace('--','–')
R=lambda p:open('../contracts-reference/'+p,encoding='utf8').read().rstrip()
trk='| Stage | Name | Who | When | Level | Status | Evidence |\n|---|---|---|---|---|---|---|\n'+'\n'.join(f"| {s['id']} | {s['title']} | {s['owner']} | {m(s['date'])} | {s['level']} | TODO | |" for s in STAGES)
tools='| Tool | Version we used | Need | Windows | macOS | Check | Why |\n|---|---|---|---|---|---|---|\n'+'\n'.join(f"| {a} | {v} | {r} | {'`'+x+'`' if x.startswith('winget') else x} | {'`'+y+'`' if y.startswith('brew') else y} | `{k}` | {z} |" for a,v,r,x,y,k,z,_ in TOOLS)
pkm=lambda P:'| Package | Version | Purpose |\n|---|---|---|\n'+'\n'.join(f'| `{a}` | {v} | {y} |' for a,v,y in P)
cur=[]
for n,title,parts,dates,learn,chk in CURRICULUMS:
    cur.append(f'### Curriculum {n}: {title} ({m(dates)})\n\n**Read:** {parts} of the PDF. **Learn:** {learn}\n')
    for s in STAGES:
        if s['id'][0]==str(n):
            cur.append(f"#### Stage {s['id']}: {s['title']}\n\n- [ ] **Done** | {s['level']} | {s['owner']} | {m(s['date'])}\n- **Goal:** {s['goal']}\n- **Input:** {s['input']}\n- **Steps:**\n"+''.join(f'  {i}. {x}\n' for i,x in enumerate(s['steps'],1))+f"- **Output:** {s['output']}\n- **Test:** {s['test']}\n- **Pass when:** {s['passed']}\n")
    cur.append(f'> **Checkpoint {n}.** {chk}\n')
g=open('guide.template.md',encoding='utf8').read()
for k,v in dict(TRACKER=trk,TOOLS=tools,PK1=pkm(CONTRACT_PKGS),PK2=pkm(WEB_PKGS),PK3=pkm(PY_PKGS),CURRICULUMS='\n'.join(cur),QUEUE=R('contracts/BlindQueue.sol'),TOKEN=R('contracts/test/TestToken.sol'),ADAPTER=R('contracts/test/MockAdapter.sol'),HARNESS=R('contracts/test/QueueHarness.sol'),CONFIG=R('hardhat.config.ts'),PKG=R('package.json'),TSC=R('tsconfig.json')).items():
    assert '{{'+k+'}}' in g,k; g=g.replace('{{'+k+'}}',v)
assert '{{' not in re.sub(r'```.*?```','',g,flags=re.S)
w('../Blind-Queue-Agent-Guide.md',g)
