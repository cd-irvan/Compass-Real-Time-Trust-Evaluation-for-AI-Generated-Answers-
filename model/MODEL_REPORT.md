
# Binary Classification Models - Comparison Report
Generated: 2025-12-05 20:00:31

## Dataset
- Total samples: 209
- Features: 9
- Classes: 2 (Well Documented, Needs Verification)
- Train/Test split: 80/20

## Model Performance

### Random Forest
- n_estimators: 500
- max_depth: None
- min_samples_split: 5
- min_samples_leaf: 2
- max_features: log2

**Test Set Performance:**
- Accuracy: 0.7619
- ROC-AUC: 0.7837

### Logistic Regression (DEPLOYED)
- C: 0.1
- penalty: L2
- solver: lbfgs

**Test Set Performance:**
- Accuracy: 0.7619
- ROC-AUC: 0.7740

## Feature Importance (Logistic Regression)

1. has_authoritative_sources: -0.6750
2. has_low_quality_sources: 0.5237
3. has_relevant_results: -0.5195
4. source_quality: 0.2422
5. total_results: 0.0878
6. oldest_result: -0.0547
7. newest_result: 0.0523
8. mean_diversity: 0.0368
9. credibility_gap: 0.0347

## Files Generated

1. models/random_forest_binary.pkl - Random Forest model (pickle)
2. models/logistic_regression_binary.pkl - Logistic Regression model (pickle)
3. models/scaler_binary.pkl - Feature scaler (pickle)
4. models/logistic_regression_binary.json - Model data (JSON)
5. models/logistic_regression_binary.js - JavaScript implementation

## Integration Instructions

The Logistic Regression model has been exported to JavaScript format.
To use in Chrome extension:

1. Copy models/logistic_regression_binary.js to chrome-extension/ folder
2. Add to manifest.json content_scripts
3. Update trust-predictor.js to use predictBinary() function

## Model Interpretation

**Positive coefficients** (increase probability of "Needs Verification"):
  - has_low_quality_sources: +0.5237
  - source_quality: +0.2422
  - total_results: +0.0878
  - newest_result: +0.0523
  - mean_diversity: +0.0368
  - credibility_gap: +0.0347

**Negative coefficients** (increase probability of "Well Documented"):
  - has_authoritative_sources: -0.6750
  - has_relevant_results: -0.5195
  - oldest_result: -0.0547
