import json
from js import window
from pyodide.ffi import create_proxy, to_js
from js import Object

async def fetch_json(url, method, headers, body):
    options = dict(method=method, headers=json.loads(headers), cache="no-store",
                   signal=window.AbortSignal.timeout(25000),
                   redirect="error")
    if body:
        options["body"] = body
    try:
        response = await window.fetch(url, to_js(options, dict_converter=Object.fromEntries))
        data = await response.text()
        return json.dumps({"status":response.status,"data":json.loads(data) if data else {}})
    except Exception:
        return json.dumps({"status":0,"data":{}})

window.day2dayFetch = create_proxy(fetch_json)
window.dispatchEvent(window.Event.new("day2day-transport-ready"))
