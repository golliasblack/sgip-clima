import json, os, sys, traceback, extrair
falhou = []
for item, titulo in json.loads(os.environ["GRUPO"]):
    print("=====", titulo, flush=True)
    try: extrair.main(item, titulo, "saida")
    except (Exception, SystemExit) as e: traceback.print_exc(); falhou.append(titulo); print(f"::warning::{titulo}: {str(e)[:200]}")
    sys.stdout.flush()
os.makedirs("saida", exist_ok=True); json.dump(falhou, open(f"saida/falhas-{os.environ['N']}.json", "w"))
