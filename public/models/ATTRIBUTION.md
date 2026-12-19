# brain.glb

Cortical surface mesh built from the **MNI ICBM 2009c Nonlinear Asymmetric** template
(`tpl-MNI152NLin2009cAsym`, 1 mm grey/white/CSF probability maps), obtained from
[TemplateFlow](https://www.templateflow.org/). Built by `scripts/build-brain-mesh.py`:

1. marching cubes on the grey-matter surface,
2. Taubin smoothing,
3. decimation to about 90k faces,
4. vertex colours that encode sulcal depth, lobe and hemisphere,
5. meshopt compression with gltfpack.

Licence (SPDX: LicenseRef-HPND-MNI), reproduced as its terms require:

> Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal Neurological
> Institute, McGill University. Permission to use, copy, modify, and distribute this software and its
> documentation for any purpose and without fee is hereby granted, provided that the above copyright
> notice appear in all copies. The authors and McGill University make no representations about the
> suitability of this software for any purpose. It is provided "as is" without express or implied
> warranty. The authors are not responsible for any data loss, equipment damage, property loss, or
> injury to subjects or patients resulting from the use or misuse of this software package.

`brain-still.webp` is a render of the same mesh with the site's own shader. It is used while the 3D
model loads and when WebGL is unavailable.
