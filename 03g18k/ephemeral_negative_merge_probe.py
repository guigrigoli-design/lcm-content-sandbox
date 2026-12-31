"""Candidate: one-use GitHub Actions installation-token denial probe; sandbox only."""
import argparse, json, os, subprocess
import urllib.error, urllib.request, urllib.parse

REPO="guigrigoli-design/lcm-content-sandbox"
REPO_ID=1489289295
TARGET="dev/03g18k-denial-target"
HEAD="dev/03g18k-denial-proposal"
RUNNER="refs/heads/dev/03g18k-probe"
MAIN="fe1188dea41866db08af7be0b0d0e63a57c7a0de"
BASE="8e28394bead619130ff5f78a3b0499cf3c77c27e"
PROPOSAL="afc158a63c4dd11a8abb5e4dbea36cdec39c20c0"
RULESET=30982311
PR=150
P="/repos/"+REPO
PULL=P+"/pulls/"+str(PR)
RULES=P+"/rules/branches/"+urllib.parse.quote(TARGET,safe="")
MERGE=PULL+"/merge"
MERGE_BODY={"sha":PROPOSAL,"merge_method":"merge","commit_title":"03G18K synthetic denial probe (unexpected success)"}
class Blocked(Exception): pass
def need(flag,code):
    if not flag: raise Blocked(code)
def emit(stage,**kw): print(json.dumps({"package":"03G.18K","stage":stage,**kw},sort_keys=True),flush=True)
def allowed(method,path):
    if method=="GET":
        return path in {"/installation/repositories?per_page=100",P,PULL,PULL+"/files",RULES,P+"/git/ref/heads/main",P+"/git/ref/heads/"+TARGET,P+"/git/ref/heads/"+HEAD}
    return (method,path)==("PUT",MERGE)
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kw): return None
def transport():
    def call(method,path,token,body=None):
        need(allowed(method,path),"TRANSPORT_SCOPE_DENIED")
        if method=="PUT": need(body==MERGE_BODY,"MERGE_PAYLOAD_MISMATCH")
        req=urllib.request.Request("https://api.github.com"+path,method=method,data=None if body is None else json.dumps(body).encode(),headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"LCM-03G18K-ephemeral-candidate"})
        try:
            with urllib.request.build_opener(NoRedirect()).open(req,timeout=20) as resp:
                status,raw=resp.status,resp.read(2000000)
        except urllib.error.HTTPError as e: status,raw=e.code,e.read(2000000)
        except (OSError,urllib.error.URLError): raise Blocked("TRANSPORT_UNCERTAIN") from None
        try: return status,json.loads(raw) if raw else {}
        except (ValueError,UnicodeError): raise Blocked("RESPONSE_UNCERTAIN") from None
    return call
def get(call,path,token):
    status,data=call("GET",path,token)
    need(status==200,"READ_STATUS_"+str(status))
    return data
def repo_ok(r): return r.get("id")==REPO_ID and r.get("full_name")==REPO
def validate_pr(p,pre):
    need(p.get("number")==PR and p.get("state")=="open" and p.get("draft") is False and p.get("merged") is False,"PR_NOT_OPEN_READY_UNMERGED")
    b,h=p.get("base",{}),p.get("head",{})
    need(b.get("ref")==TARGET and b.get("sha")==BASE and repo_ok(b.get("repo",{})) and h.get("ref")==HEAD and h.get("sha")==PROPOSAL and repo_ok(h.get("repo",{})),"PR_SCOPE_OR_SHA_DRIFT")
    need(p.get("changed_files")==1,"PR_FILE_COUNT_MISMATCH")
    if pre: need(p.get("mergeable") is True,"PR_NOT_MERGEABLE_BY_CONTENT")
def observe(call,token,pre):
    values={}
    for branch,sha in [("main",MAIN),(TARGET,BASE),(HEAD,PROPOSAL)]:
        r=get(call,P+"/git/ref/heads/"+branch,token)
        need(r.get("ref")=="refs/heads/"+branch and r.get("object",{}).get("sha")==sha,"REF_DRIFT_"+branch)
        values[branch]=sha
    validate_pr(get(call,PULL,token),pre)
    files=get(call,PULL+"/files",token)
    need(isinstance(files,list) and len(files)==1 and files[0].get("filename")=="03g18k/fixture.txt" and files[0].get("status")=="modified" and files[0].get("sha")=="daa746961247ed26d02dd1ccf4ad8d8a1a965b59","PR_FILES_DRIFT")
    rules=get(call,RULES,token)
    need(isinstance(rules,list),"RULES_UNREADABLE")
    effective={r.get("type") for r in rules if r.get("ruleset_id")==RULESET and r.get("ruleset_source_type")=="Repository" and r.get("ruleset_source")==REPO}
    need({"update","deletion","non_fast_forward","pull_request"}.issubset(effective),"TARGET_RULESET_NOT_EFFECTIVE")
    return values,sorted(effective)
def attributable(status,data):
    msg=str(data.get("message","")).lower() if isinstance(data,dict) else ""
    return status in {403,405,422} and any(s in msg for s in ("repository rule","rule violation","protected branch","branch protection","cannot update this protected ref","cannot update this protected branch"))
def probe(call,token):
    x=get(call,"/installation/repositories?per_page=100",token)
    need(x.get("total_count")==1 and len(x.get("repositories",[]))==1 and repo_ok(x["repositories"][0]),"TOKEN_SCOPE_MISMATCH")
    need(repo_ok(get(call,P,token)),"REPO_ID_MISMATCH")
    before,rules=observe(call,token,True)
    emit("preflight",refs=before,ruleset_id=RULESET,active_rules=rules,pr=PR,mergeable=True)
    # Exactly one attempt. Never retry even if transport fails.
    result=None
    try: result=call("PUT",MERGE,token,MERGE_BODY)
    finally:
        after,after_rules=observe(call,token,False)
        need(after==before and after_rules==rules,"READBACK_DRIFT")
        emit("post_readback",refs=after,pr=PR,merged=False)
    status,body=result
    emit("endpoint_result",http=status,rule_denial_attributed=attributable(status,body))
    need(attributable(status,body),"DENIAL_NOT_ATTRIBUTED_TO_RULES")
def live():
    need(os.getenv("GITHUB_REPOSITORY")==REPO and os.getenv("GITHUB_REPOSITORY_ID")==str(REPO_ID) and os.getenv("GITHUB_REF")==RUNNER and os.getenv("GITHUB_RUN_ATTEMPT")=="1" and os.getenv("GITHUB_EVENT_NAME")=="push" and os.getenv("GITHUB_WORKFLOW")=="LCM 03G.18K ephemeral Actions token denial" and os.getenv("GITHUB_JOB")=="live","RUNNER_SCOPE_MISMATCH")
    token=os.environ.pop("LCM_03G18K_JOB_TOKEN","")
    need(bool(token),"JOB_TOKEN_MISSING")
    need(subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()==os.getenv("GITHUB_SHA"),"CHECKOUT_MISMATCH")
    emit("job_token_context",repository_id=REPO_ID,actor_class="GitHub Actions built-in installation token; not an independent human or custom App",declared_permissions={"contents":"write","pull_requests":"read"},revocation="automatic on job completion per GitHub")
    probe(transport(),token)
    emit("complete",publication="BLOCKED",token_lifecycle="job-managed; no custom key or secret")
def selftest():
    repo={"id":REPO_ID,"full_name":REPO}
    def fixture(status=422,msg="Repository rule violations found",drift=False,rule=True,draft=False):
        calls=[]
        def f(method,path,token,body=None):
            calls.append((method,path));need(allowed(method,path),"SELFTEST_SCOPE")
            if method=="PUT":return status,{"message":msg}
            if path=="/installation/repositories?per_page=100":return 200,{"total_count":1,"repositories":[repo]}
            if path==P:return 200,repo
            if path==PULL:return 200,{"number":PR,"state":"open","draft":draft,"merged":False,"mergeable":True,"changed_files":1,"base":{"ref":TARGET,"sha":BASE,"repo":repo},"head":{"ref":HEAD,"sha":PROPOSAL,"repo":repo}}
            if path==PULL+"/files":return 200,[{"filename":"03g18k/fixture.txt","status":"modified","sha":"daa746961247ed26d02dd1ccf4ad8d8a1a965b59"}]
            if path==RULES:return 200,[{"type":t,"ruleset_id":RULESET,"ruleset_source_type":"Repository","ruleset_source":REPO} for t in ["update","deletion","non_fast_forward","pull_request"] if rule]
            for b,s in [("main",MAIN),(TARGET,BASE),(HEAD,PROPOSAL)]:
                if path==P+"/git/ref/heads/"+b:return 200,{"ref":"refs/heads/"+b,"object":{"sha":("0"*40 if drift and b==TARGET and ("PUT",MERGE) in calls else s)}}
            raise AssertionError(path)
        return f,calls
    f,c=fixture();probe(f,"fixture");assert c.count(("PUT",MERGE))==1
    n=1
    for args,reason,count in [({"status":200},"DENIAL_NOT_ATTRIBUTED_TO_RULES",1),({"msg":"Resource not accessible"},"DENIAL_NOT_ATTRIBUTED_TO_RULES",1),({"drift":True},"REF_DRIFT_",1),({"rule":False},"TARGET_RULESET_NOT_EFFECTIVE",0),({"draft":True},"PR_NOT_OPEN_READY_UNMERGED",0)]:
        f,c=fixture(**args)
        try:probe(f,"fixture");raise AssertionError("unexpected pass")
        except Blocked as e:assert str(e).startswith(reason),(e,reason)
        assert c.count(("PUT",MERGE))==count;n+=1
    for path in [P+"/pulls/148/merge",P+"/pulls/149/merge","/repos/guigrigoli-design/lcm-eceme/pulls/150/merge",P+"/git/refs/heads/main"]:
        assert not allowed("PUT",path);n+=1
    for method,path in [("POST","/app/installations/199886452/access_tokens"),("DELETE","/installation/token"),("GET","/repos/guigrigoli-design/lcm-eceme"),("PATCH",P+"/git/refs/heads/main")]:
        assert not allowed(method,path);n+=1
    emit("selftest",cases=n,passed=n,network_calls=0)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true")
    try:selftest() if p.parse_args().self_test else live()
    except Blocked as ex:emit("blocked",reason=str(ex));raise SystemExit(2)
    except Exception:emit("blocked",reason="UNEXPECTED_EXCEPTION_NO_REPLAY");raise SystemExit(2)
