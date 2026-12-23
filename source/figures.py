"""Turns simulation/results/simulation.csv into the small tables the PDF plots."""
import csv
R=list(csv.DictReader(open('../simulation/results/simulation.csv')))
g={(r['sweep'],float(r['value']),r['mechanism'],r['metric']):r for r in R}
for sw in('cash','nerve_whale','nerve_crowd','fear'):
    vs=sorted({k[1] for k in g if k[0]==sw})
    with open(f'gen/{sw}.csv','w') as f:
        f.write('x,'+','.join(f'{m}{s}' for m in('F','P','B') for s in('','lo','hi','join'))+'\n')
        for v in vs:
            row=[v]
            for m in('FCFS','PUBLIC','BLIND'):
                a=g[sw,v,m,'small'];row+=[100*float(a['mean']),100*float(a['p5']),100*float(a['p95']),100*float(g[sw,v,m,'joined']['mean'])]
            f.write(','.join(f'{x:.3f}' for x in row)+'\n')
N={'FCFS':'First come, first served','PUBLIC':'Public equal share','BLIND':'Blind Queue'}
M=[('small','Small savers paid in round 1'),('worst','Worst treated small saver'),('gap','Gap in treatment (points)'),('paid_nothing','Requests paid nothing'),('joined','Savers who joined the exit')]
o=[]
for k,l in M:
    for i,m in enumerate(N):
        a=g['base',0,m,k];p=lambda q:f"{100*float(a[q]):.1f}"
        bad='low' if k in('small','worst') else 'high'
        o.append(f"{l if i==0 else ''}&{N[m]}&{p('median')}&{p('mean')}&{p('p5')}&{p('p95')}&{p(bad)}\\\\"+('\\addlinespace[3pt]' if i==2 else ''))
open('gen/base.tex','w').write('\n'.join(o)+'\\bottomrule')
o=[]
for sw,v,l in[('order',0,'Random order in place of large holder first'),('users',20,'20 savers'),('users',500,'500 savers'),('cash',.1,'Cash covers 10\\% of deposits'),('cash',.7,'Cash covers 70\\%'),('whale',0,'No large holder'),('whale',.5,'Large holder owns 50\\%'),('over',1,'Everyone in need asks for everything'),('J',4,'4 steps'),('J',64,'64 steps'),('J',1024,'1,024 steps')]:
    f=lambda m,q='mean':f"{100*float(g[sw,v,m,'small'][q]):.1f}"
    o.append(f"{l}&{f('FCFS')} ({f('FCFS','p5')}--{f('FCFS','p95')})&{f('PUBLIC')}&{f('BLIND')}\\\\")
open('gen/sweeps.tex','w').write('\n'.join(o)+'\\bottomrule');print(open('gen/base.tex').read());print(open('gen/sweeps.tex').read())
