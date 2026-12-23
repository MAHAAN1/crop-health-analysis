# CropScope research-only Sentinel-1 benchmark

Source: [Sen1Floods11 v1.1](https://github.com/cloudtostreet/Sen1Floods11), Bonafilia, Tellman, Anderson and Issenberg (CVPR Workshops 2020), [publication](https://openaccess.thecvf.com/content_CVPRW_2020/html/w11/Bonafilia_Sen1Floods11_A_Georeferenced_Dataset_to_Train_and_Test_Deep_Learning_CVPRW_2020_paper.html). Dataset authors publish 446 hand-labeled scenes; the pilot uses a fixed stratified sample of 76 scene pairs selected without reading imagery or labels.

## Reproducibility
Use Python 3.12 with NumPy 2.3.5 and scikit-learn 1.8.0; extraction also works in a separate system Python with GDAL 3.10.3 and NumPy 2.2.4. Download only directly from the authors' public bucket. No raw tiles are committed.

```sh
for split in train valid test bolivia; do
  curl --fail --location "https://storage.googleapis.com/sen1floods11/v1.1/splits/flood_handlabeled/flood_${split}_data.csv" -o "${split}.csv"
done
python select_manifest.py   # deterministic seed 20261223; matches committed manifest
python download.py
sha256sum -c checksums.sha256 # fixed pilot manifest only
python extract_samples.py  # use the Python interpreter with GDAL bindings
OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 python benchmark.py
python verify_model.py
```

For a *new* full-size experiment, run in a separate folder with `python select_manifest.py --all`; do not compare those results directly to this pilot without matching the splits and protocol.

## Protocol
- Training: 4 randomly selected official training chips from each of Ghana, Mekong, Nigeria, Paraguay, Somalia, Spain and USA.
- Validation: 2 official validation chips per same event; choose model family and decision cutoff only here.
- Same-region test: 2 official test chips per same event, never used to fit or select.
- Geographic holdout: 5 chips each from India, Pakistan, Sri Lanka and Bolivia; no chip from any of these events is used for fitting or calibration. Sampling pools all author-provided subsets for the held-out countries. These are custom subsets, not the paper's full official test score.
- Georegistration and label QA: check dimensions, CRS and transforms; drop unlabelled (-1) and nonfinite observations. A scene with no valid paired pixels is excluded and reported rather than substituted. Up to 16,384 valid pixel locations per scene are sampled uniformly without replacement with a chip-ID-derived seed. Do not regard neighboring pixels as independent field observations.
- Inputs: VV, VH (dB) and their difference. Compare a simple VH cutoff against balanced logistic regression and a depth-six decision tree. Validation water IoU selects cutoff/model; class-balanced scores are not calibrated physical probabilities. Report water IoU, F1, precision, recall, overall accuracy, counts, and event-specific results. Verify exported JSON independently of scikit-learn by reproducing test confusion matrices.

## Deployment boundary
The hand labels describe total visible surface water, not necessarily newly flooded land; they were interpreted from satellite imagery rather than independent field surveys. A single-date water score is NOT crop damage, NDVI, yield loss, or flooding caused by a disaster. The present app uses terrain-normalized mean Gamma0 and a Lee filter; a model trained on native per-pixel Sigma0 dB cannot be applied to those averages. Before adding a live model, validate the matching pixel preprocessing and georeferencing against truly independent local observations, distinguish pre-existing water, assess uncertainty and verify a local Telangana test set.

The author's repo documents training and evaluation, but the [dataset licensing issue](https://github.com/cloudtostreet/Sen1Floods11/issues/18) is unresolved. Keep weights and raw data out of the public app/repository until publication rights and intended operational use are confirmed. This folder contains original experiment code, references, aggregate metrics and a reproducible chip manifest only. Do not make recommendations or insurance decisions from the model.

See `metrics.json` for measured results. This experiment does not modify the production API or UI.

## Pilot outcome (2026-12-23)
- 76 selected tiles, 74 usable across 11 flood-event regions; two Ghana chips had no valid paired observations and were excluded (one validation and one test).
- 1,212,416 uniformly sampled valid pixel observations: 458,752 fit, 212,992 validation, 212,992 same-region test and 327,680 geographically unseen test.
- The depth-six decision tree won on validation (45.47% IoU). Its threshold was selected before inspecting tests.
- Same-region water IoU 61.98%, F1 76.53%, precision 83.11%, recall 70.92%.
- Geographic holdout water IoU 34.81%, F1 51.64%, precision 42.82%, recall 65.04%; the India subset achieved 33.61% IoU and 49.26% water recall.
- The majority-class always-dry baseline accuracy is 93.84% on the geographic holdout, higher than the tree's 92.49% despite detecting no water. Thus overall accuracy is misleading. The geographic test is a clear release blocker, not a passing crop-damage validation.
- A standalone NumPy inference check reproduced all six trained/baseline confusion matrices on both test partitions. See `verify.log`.
- Prior live Khammam test remains relevant for existing radar workflow, but does not validate this new model. Do not deploy these experimental scores or weights.
