# Blender 3.6+ / 4.x
# Run from assets/characters:
# blender --background --python tools/generate_characters.py
import bpy, json, math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]

def material(name, hex_color, roughness=0.72):
    rgb = [int(hex_color[i:i+2], 16) / 255 for i in (1, 3, 5)]
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = roughness
    return m

def sphere(name, loc, scale, mat, bone, rig):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    for p in obj.data.polygons: p.use_smooth = True
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new("Character Armature", "ARMATURE")
    mod.object = rig
    return obj

def segment(name, a, b, radius, mat, bone, rig):
    mid = (Vector(a) + Vector(b)) / 2
    direction = Vector(b) - Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=direction.length, location=mid)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new("Soft edges", "BEVEL")
    bevel.width = radius * .2
    bevel.segments = 3
    vg = obj.vertex_groups.new(name=bone)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    arm = obj.modifiers.new("Character Armature", "ARMATURE")
    arm.object = rig
    return obj

def make_rig(name, h):
    bpy.ops.object.armature_add(enter_editmode=True)
    rig = bpy.context.object
    rig.name = name + "_RIG"
    bones = rig.data.edit_bones
    root = bones[0]
    root.name = "root"
    root.head, root.tail = (0,0,.05), (0,0,.25)
    specs = {
      "spine":((0,0,h*.46),(0,0,h*.68),"root"),
      "neck":((0,0,h*.68),(0,0,h*.75),"spine"),
      "head":((0,0,h*.75),(0,0,h*.88),"neck")
    }
    for side, s in (("L",1),("R",-1)):
      specs.update({
       "upper_arm."+side:((s*.13,0,h*.66),(s*.29,0,h*.57),"spine"),
       "forearm."+side:((s*.29,0,h*.57),(s*.39,0,h*.47),"upper_arm."+side),
       "hand."+side:((s*.39,0,h*.47),(s*.43,0,h*.44),"forearm."+side),
       "thigh."+side:((s*.085,0,h*.46),(s*.09,0,h*.27),"root"),
       "shin."+side:((s*.09,0,h*.27),(s*.09,0,h*.07),"thigh."+side),
       "foot."+side:((s*.09,0,h*.07),(s*.09,-.13,h*.04),"shin."+side)
      })
    for n,(head,tail,parent) in specs.items():
      b = bones.new(n); b.head=head; b.tail=tail; b.parent=bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    rig.show_in_front = True
    return rig

def add_actions(rig, name):
    rig.animation_data_create()
    for action_name, frames in {
      "idle": [(1,0),(16,.025),(32,0),(48,-.025),(60,0)],
      "walk_cycle": [(1,.45),(16,0),(31,-.45),(46,0),(61,.45)],
      "run_cycle": [(1,.8),(10,-.8),(19,.8)],
      "wave": [(1,0),(12,-.8),(24,-.3),(36,-.8),(48,0)]
    }.items():
      action = bpy.data.actions.new(name + "_" + action_name)
      rig.animation_data.action = action
      for pb in rig.pose.bones: pb.rotation_mode = "XYZ"
      target = "upper_arm.R" if action_name == "wave" else "spine"
      for frame, angle in frames:
        pb = rig.pose.bones.get(target)
        pb.rotation_euler[0] = angle
        pb.keyframe_insert(data_path="rotation_euler", frame=frame, group=target)
      for fc in action.fcurves:
        if action_name in ("idle","walk_cycle","run_cycle"):
          fc.modifiers.new("CYCLES")
      rig.animation_data.action = None

def build(name):
    cfg = json.loads((ROOT/name/"character.json").read_text())
    h = cfg["dimensions_m"]["height"]
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    mats = {k:material(name+"_"+k,v) for k,v in cfg["palette"].items()}
    skin = mats["skin"]; cloth = mats["navy"]; pants = mats["trousers"]; shoe = mats["shoe"]
    hair = mats.get("hair", mats.get("hijab"))
    rig = make_rig(name,h)
    sphere(name+"_torso",(0,0,h*.57),(.19,.11,h*.14),cloth,"spine",rig)
    sphere(name+"_head",(0,0,h*.80),(.115,.105,.14),skin,"head",rig)
    sphere(name+"_neck",(0,0,h*.72),(.055,.055,.055),skin,"neck",rig)
    if name == "arka":
      sphere(name+"_hair",(0,.005,h*.865),(.12,.11,.075),hair,"head",rig)
    else:
      hijab = mats["hijab"]
      sphere(name+"_hijab_cap",(0,.012,h*.845),(.125,.115,.105),hijab,"head",rig)
      sphere(name+"_hijab_front",(0,-.015,h*.735),(.15,.07,.07),hijab,"neck",rig)
      for s in (-1,1): sphere(name+"_hijab_side",(s*.085,-.01,h*.79),(.055,.075,.13),hijab,"head",rig)
    for s,side in ((1,"L"),(-1,"R")):
      sphere(name+"_eye_"+side,(s*.043,-.098,h*.815),(.022,.012,.014),material(name+"_eye_white","#F5F3EF"),"head",rig)
      segment(name+"_upper_arm_"+side,(s*.13,0,h*.66),(s*.29,0,h*.57),.052,cloth,"upper_arm."+side,rig)
      segment(name+"_forearm_"+side,(s*.29,0,h*.57),(s*.39,0,h*.47),.043,cloth,"forearm."+side,rig)
      sphere(name+"_hand_"+side,(s*.405,-.005,h*.445),(.035,.035,.045),skin,"hand."+side,rig)
      segment(name+"_thigh_"+side,(s*.085,0,h*.46),(s*.09,0,h*.27),.065,pants,"thigh."+side,rig)
      segment(name+"_shin_"+side,(s*.09,0,h*.27),(s*.09,0,h*.07),.045,pants,"shin."+side,rig)
      sphere(name+"_shoe_"+side,(s*.09,-.045,h*.035),(.06,.11,.035),shoe,"foot."+side,rig)
    add_actions(rig,name)
    out = ROOT/name/"3d-model"
    out.mkdir(parents=True,exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+"_master.blend")))
    bpy.ops.export_scene.gltf(filepath=str(out/(name+".glb")),export_format="GLB",export_animations=True)
    print("Generated starter model:",name)

for character in ("arka","alina"):
    build(character)
