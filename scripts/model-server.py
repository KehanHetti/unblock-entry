"""A small OpenAI-compatible server over llama.cpp, for comparing free models on a CPU.
Usage: python scripts/model-server.py MODEL.gguf [port]     (needs: pip install llama-cpp-python)"""
import json, os, resource, sys, time
from http.server import BaseHTTPRequestHandler, HTTPServer
from llama_cpp import Llama

path, port = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8099
started = time.time()
llm = Llama(model_path=path, n_ctx=4096, n_threads=os.cpu_count(), seed=1, verbose=False)
load_seconds = round(time.time() - started, 1)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.reply(200, {'load_seconds': load_seconds, 'peak_memory_mb': resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024})

    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers['content-length'])))
        schema = request['response_format']['json_schema']['schema']
        messages = request['messages']
        # The schema is enforced by a grammar; it is also shown to the model so it knows the field names.
        messages[0]['content'] += '\nReply with JSON matching this schema: ' + json.dumps(schema)
        llm.reset()
        out = llm.create_chat_completion(messages=messages, temperature=request.get('temperature', 0.2), max_tokens=700,
                                         response_format={'type': 'json_object', 'schema': schema})
        out['model'] = os.path.basename(path).removesuffix('.gguf')
        self.reply(200, out)

HTTPServer(('127.0.0.1', port), Handler).serve_forever()
