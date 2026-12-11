"""Reference runner for tools/parity.mjs: applies Blender operators to meshes sent as JSON.

Usage: python blender_run.py <cases.json> <results.json>      (needs `pip install bpy`)

Each case: { name, verts: [[x,y,z]], faces: [[i,...]], sel: [bool per face],
             edges: [[i, j, {crease, sharp, seam, bevel, sel}]], groups: {name: [w per vert]}, code }
`code` is Python run with these names in scope:
  bpy, bmesh, math, mathutils, Vector, obj (active, selected mesh object), mesh (obj.data),
  edge(i, j) -> edge index, edit(fn) -> run fn(bm) on an edit-mode style BMesh and write it back,
  modifier(type, **props) -> add a modifier (applied when the result is read).
Coordinates are passed through unchanged (our Y axis is Blender's Y axis).
Set `result = some_object` in the snippet to return a different object.
"""
import json
import math
import sys

import bpy  # must come first: it makes bmesh and mathutils importable

import bmesh  # noqa: E402
import mathutils  # noqa: E402
from mathutils import Vector  # noqa: E402


def run_case(case):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new(case["name"])
    mesh.from_pydata([tuple(v) for v in case["verts"]], [], [tuple(f) for f in case["faces"]])
    mesh.update()
    obj = bpy.data.objects.new(case["name"], mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    lookup = {tuple(sorted(e.vertices)): e.index for e in mesh.edges}

    def edge(i, j):
        return lookup[tuple(sorted((i, j)))]

    # from_pydata leaves everything selected: start from a clean selection.
    for v in mesh.vertices:
        v.select = False
    for e in mesh.edges:
        e.select = False
    for poly in mesh.polygons:
        poly.select = False
    sel = case.get("sel")
    if sel:
        for poly, s in zip(mesh.polygons, sel):
            poly.select = bool(s)
    marks = case.get("edges") or []
    if marks:
        def attr(name, kind):
            return mesh.attributes.get(name) or mesh.attributes.new(name, kind, "EDGE")
        for i, j, d in marks:
            k = edge(i, j)
            if d.get("crease"):
                attr("crease_edge", "FLOAT").data[k].value = d["crease"]
            if d.get("bevel"):
                attr("bevel_weight_edge", "FLOAT").data[k].value = d["bevel"]
            if d.get("sharp"):
                attr("sharp_edge", "BOOLEAN").data[k].value = True
            if d.get("seam"):
                mesh.edges[k].use_seam = True
            if d.get("sel"):
                mesh.edges[k].select = True
    for name, weights in (case.get("groups") or {}).items():
        group = obj.vertex_groups.new(name=name)
        for i, w in enumerate(weights):
            if w > 0:
                group.add([i], w, "REPLACE")

    def edit(fn):
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        fn(bm)
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()

    def modifier(kind, **props):
        mod = obj.modifiers.new(kind.title(), kind)
        for key, value in props.items():
            setattr(mod, key, value)
        return mod

    scope = dict(bpy=bpy, bmesh=bmesh, math=math, mathutils=mathutils, Vector=Vector, obj=obj, mesh=mesh,
                 edge=edge, edit=edit, modifier=modifier, result=None)
    exec(case["code"], scope)
    target = scope.get("result") or obj
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = target.evaluated_get(depsgraph)
    out = evaluated.to_mesh()
    world = target.matrix_world
    data = {
        "name": case["name"],
        "verts": [list(world @ v.co) for v in out.vertices],
        "faces": [list(p.vertices) for p in out.polygons],
    }
    evaluated.to_mesh_clear()
    return data


def main():
    cases = json.load(open(sys.argv[1]))
    results = []
    for case in cases:
        try:
            results.append(run_case(case))
        except Exception as error:  # report per case, keep going
            results.append({"name": case["name"], "error": f"{type(error).__name__}: {error}"})
    json.dump({"blender": bpy.app.version_string, "results": results}, open(sys.argv[2], "w"))


main()
