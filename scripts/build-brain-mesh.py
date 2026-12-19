"""
Builds public/models/brain.glb: an anatomical cortex mesh extracted from the
ICBM 152 Nonlinear Asymmetric 2009c template (MNI152NLin2009cAsym), via TemplateFlow.

  Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre,
  Montreal Neurological Institute, McGill University. (LicenseRef-HPND-MNI,
  redistribution permitted with this notice; see public/models/ATTRIBUTION.md)

Run (one-off; the generated GLB is committed):
  python3 -m venv .venv && .venv/bin/pip install numpy scipy nibabel scikit-image trimesh fast-simplification
  curl -O https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/tpl-MNI152NLin2009cAsym_res-01_label-GM_probseg.nii.gz
  curl -O https://templateflow.s3.amazonaws.com/tpl-MNI152NLin2009cAsym/tpl-MNI152NLin2009cAsym_res-01_label-WM_probseg.nii.gz
  .venv/bin/python scripts/build-brain-mesh.py <dir-with-niftis> /tmp/brain-raw.glb
  npx gltfpack -i /tmp/brain-raw.glb -o public/models/brain.glb -cc -vp 12 -vn 8 -vc 8

Vertex colour channels (read by the client shader, not shown as colour):
  R = sulcal depth (0 = deep in a sulcus, 1 = crown of a gyrus)
  G = region id / 8 (0 frontal, 1 parietal, 2 temporal, 3 occipital, 4 cerebellum)
  B = left/right hemisphere (0 / 1)
"""

import sys
import numpy as np
import nibabel as nib
import trimesh
import fast_simplification
from scipy import ndimage
from skimage import measure

src, out = sys.argv[1], sys.argv[2]
TARGET_FACES = int(sys.argv[3]) if len(sys.argv) > 3 else 90_000

gm = nib.load(f"{src}/tpl-MNI152NLin2009cAsym_res-01_label-GM_probseg.nii.gz")
wm = nib.load(f"{src}/tpl-MNI152NLin2009cAsym_res-01_label-WM_probseg.nii.gz")
tissue = np.asarray(gm.dataobj, dtype=np.float32) + np.asarray(wm.dataobj, dtype=np.float32)
aff = gm.affine

# world z (mm) of each voxel slice: drop the brainstem below the cerebellum
zs = aff[2, 2] * np.arange(tissue.shape[2]) + aff[2, 3]
tissue[:, :, zs < -52] = 0
tissue = ndimage.gaussian_filter(tissue, 0.55)
# keep the largest connected blob (removes stray voxels)
lab, n = ndimage.label(tissue > 0.5)
if n > 1:
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    tissue[lab != (np.argmax(sizes) + 1)] = 0
tissue = np.pad(tissue, 2)

verts, faces, _, _ = measure.marching_cubes(tissue, level=0.5, step_size=1)
verts = verts - 2
verts = nib.affines.apply_affine(aff, verts)  # → MNI mm (RAS)
mesh = trimesh.Trimesh(verts, faces[:, ::-1], process=True)
mesh = max(mesh.split(only_watertight=False), key=lambda m: len(m.faces))
trimesh.smoothing.filter_taubin(mesh, lamb=0.5, nu=-0.53, iterations=12)

v, f = fast_simplification.simplify(mesh.vertices.astype(np.float32), mesh.faces.astype(np.int32), 1 - TARGET_FACES / len(mesh.faces))
mesh = trimesh.Trimesh(v, f, process=True)
trimesh.smoothing.filter_taubin(mesh, lamb=0.5, nu=-0.53, iterations=4)
mesh.fix_normals()

mni = mesh.vertices.copy()

# sulcal depth: signed offset from a heavily smoothed hull, along the normal
hull = mesh.copy()
trimesh.smoothing.filter_laplacian(hull, lamb=0.9, iterations=60)
d = np.einsum("ij,ij->i", mesh.vertices - hull.vertices, mesh.vertex_normals)
lo, hi = np.percentile(d, [3, 97])
depth = np.clip((d - lo) / (hi - lo), 0, 1)

# coarse lobes from MNI coordinates (visual grouping only, not an atlas)
x, y, z = mni[:, 0], mni[:, 1], mni[:, 2]
region = np.full(len(mni), 1)  # parietal
region[y > -18 + 0.25 * np.maximum(0, z - 40)] = 0  # frontal
region[(z < 8 - 0.2 * np.maximum(0, -y)) & (y > -70) & (np.abs(x) > 28)] = 2  # temporal
region[(y < -72) & (z > -12)] = 3  # occipital
region[(y < -40) & (z < -12)] = 4  # cerebellum
hemi = (x > 0).astype(np.float32)

colors = np.stack([depth, region / 8.0, hemi, np.ones_like(depth)], 1)
colors = (colors * 255).round().astype(np.uint8)

# MNI RAS → three.js: x = -x (keeps winding), y = superior, z = anterior (faces the camera)
p = np.stack([-x, z, y], 1)
p -= (p.max(0) + p.min(0)) / 2
p /= np.linalg.norm(p, axis=1).max()
out_mesh = trimesh.Trimesh(p, mesh.faces, vertex_colors=colors, process=False)
out_mesh.export(out)
print(f"{len(out_mesh.vertices)} verts, {len(out_mesh.faces)} faces → {out}")
