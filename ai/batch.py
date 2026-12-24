"""Create a private Kaggle job from only estimate.py, or retrieve the output from our own job."""
import argparse
from pathlib import Path
import json, subprocess, shutil, uuid, os
os.environ['PYTHONUTF8']='1'
from kaggle import api

root=Path(__file__).resolve().parents[1]
folder=root/'.local'/'qwen-batch'
folder.mkdir(parents=True,exist_ok=True)
meta=folder/'kernel-metadata.json'
cmd=argparse.ArgumentParser()
cmd.add_argument('action',choices=['run','status','download'])
action=cmd.parse_args().action
if not meta.exists():
    if action!='run':raise SystemExit('No local run metadata')
    name='paani-estimates-'+uuid.uuid4().hex[:8]
    owner=api.get_config_value('username')
    if not owner:raise SystemExit('Configure Kaggle CLI first')
    spec={'id':owner+'/'+name,'title':name.replace('-',' ').title(),'code_file':'estimate.py',
          'language':'python','kernel_type':'script','is_private':True,'enable_gpu':False,
          'enable_internet':False,'dataset_sources':[],'kernel_sources':[],'competition_sources':[],
          'model_sources':['qwen-lm/qwen-3/transformers/1.7b/1']}
    meta.write_text(json.dumps(spec))
spec=json.loads(meta.read_text())
if not spec['is_private']: raise SystemExit('Private notebooks only')
if action=='run':
    shutil.copyfile(root/'ai'/'estimate.py',folder/'estimate.py')
    if set(p.name for p in folder.iterdir())-{'estimate.py','kernel-metadata.json'}:raise SystemExit('Unexpected files')
    subprocess.run(['kaggle','kernels','push','-p',str(folder),'-t','1200'],check=True)
elif action=='status':
    subprocess.run(['kaggle','kernels','status',spec['id']],check=True)
else:
    subprocess.run(['kaggle','kernels','output',spec['id'],'-p',str(root/'.local'/'estimates')],check=True,stdout=subprocess.DEVNULL)
    print((root/'.local'/'estimates'/'estimates.json').read_text())
