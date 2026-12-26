import subprocess,os,time
B='https://dadosabertos.aneel.gov.br/dataset/ccb25653-f07b-4f28-84c2-62a89d1f5a56/resource/'
U={'2026':B+'cf722d0b-aa04-4681-bcd9-8a737e857182/download/interrupcoes-energia-eletrica-2026.parquet','2025':B+'691de320-cb3d-471b-b9ec-8c1b86af8c83/download/interrupcoes-energia-eletrica-2025.parquet'}
def baixar(anos=('2026','2025')):
    os.makedirs('cache',exist_ok=True); ok=[]
    for a in anos:
        f=f'cache/{a}.parquet'
        for t in range(25):
            if os.path.exists(f): break
            r=subprocess.run(['curl','-sSfL','--connect-timeout','30','--speed-limit','2000','--speed-time','60','-C','-','-o',f+'.tmp',U[a]])
            if r.returncode==0: os.rename(f+'.tmp',f)
            else: time.sleep(20)
        if os.path.exists(f): ok.append(a); print(a,os.path.getsize(f),flush=True)
    return ok
