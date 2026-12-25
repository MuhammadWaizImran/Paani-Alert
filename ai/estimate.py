"""Kaggle-only batch of generic repair categories. No incident data or service keys."""
import json
from pathlib import Path
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

root = next(p.parent for p in Path('/kaggle/input').rglob('config.json')
            if 'qwen3' in p.read_text().lower() and list(p.parent.glob('*.safetensors')))
device = "cuda" if torch.cuda.is_available() else "cpu"
torch.set_num_threads(3)
tok = AutoTokenizer.from_pretrained(str(root), local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(
    str(root), torch_dtype=torch.float16 if device == 'cuda' else torch.float32,
    use_safetensors=True, local_files_only=True).to(device).eval()
# Pilot planning allowances for task classes. These are editable assumptions,
# never measured durations. The model identifies the example's scope.
allowances = {'cleaning': 20, 'replacement': 45, 'diagnosis': 60, 'clearance': 90}
categories = {
    'leak': 'Isolate a leaking tap, reseat the joint and test for drips.',
    'broken_fixture': 'Remove a damaged tap handle, fit a stocked replacement and check operation.',
    'low_flow': 'Remove and clean one clogged tap aerator and check flow.',
    'no_flow': 'Trace a supply interruption across several valves and test the outlet. Allow for diagnosis only.',
    'drainage': 'Isolate a blocked surface drain, clear debris with tools from the surface and test drainage.',
}
def scores_for(description):
    prompt = ('You route work orders for a water utility. Choose exactly one letter A, B, C or D.\n'
              'A: remove mineral deposits or dirt from a fixture filter or aerator.\n'
              'B: fix a leaking connection or replace a damaged fixture component.\n'
              'C: investigate a water outage or trace a supply fault.\n'
              'D: unblock a sewer or surface drain.\n'
              'Examples:\nClear silt from a stormwater channel -> D\nFind why the supply stopped -> C\n'
              'Replace a worn seal on a faucet -> B\nWash a mesh strainer -> A\n'
              'Order: ' + description + '\nReturn one letter only.')
    text = tok.apply_chat_template([{'role':'user','content':prompt}], tokenize=False,
                                   add_generation_prompt=True, enable_thinking=False)
    context = tok.encode(text, add_special_tokens=False)
    answers = [tok.encode(m, add_special_tokens=False) for m in 'ABCD']
    assert all(len(a)==1 for a in answers)
    size = max(map(len, answers))
    batch = torch.tensor([context + a + [tok.eos_token_id] * (size - len(a))
                          for a in answers], device=device)
    # Right padding comes after the scored tokens in this causal model.
    logits = model(input_ids=batch, use_cache=False, logits_to_keep=size+1).logits
    probs = logits[:, :-1].float().log_softmax(dim=-1)
    scores = probs.gather(2, batch[:, -size:, None]).squeeze(-1)
    valid = torch.arange(size, device=device)[None, :] < torch.tensor(
        [len(a) for a in answers], device=device)[:, None]
    return scores.masked_fill(~valid, 0).sum(dim=1)
results = {}
with torch.inference_mode():
    for fault,description in categories.items():
        results[fault] = list(allowances)[int(scores_for(description).argmax())]
out={'model':'Qwen3-1.7B','mode':'kaggle-batch','method':'scope_allowance',
     'classes':results,'minutes':{k:allowances[v] for k,v in results.items()}}
Path('/kaggle/working/estimates.json').write_text(json.dumps(out))
print(out)
