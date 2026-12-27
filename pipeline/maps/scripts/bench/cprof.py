"""cProfile around blender_render.py (same CLI):
  blender -b --factory-startup -P scripts/bench/cprof.py -- <scene.json> <eye|top> <out> [samples]
Writes $CPROF_OUT (default /tmp/render.prof) and prints the top functions by own time and by cumulative time.
"""
import cProfile, io, os, pstats, runpy

out = os.environ.get('CPROF_OUT', '/tmp/render.prof')
pr = cProfile.Profile()
pr.enable()
try:
    runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender_render.py'),
                   run_name='__main__')
finally:
    pr.disable()
    pr.dump_stats(out)
    for key in ('tottime', 'cumulative'):
        s = io.StringIO()
        pstats.Stats(pr, stream=s).sort_stats(key).print_stats(30)
        print(f'==== by {key}\n' + s.getvalue())
