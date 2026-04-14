import pandas as pd
df = pd.read_csv('features_30_sec.csv')
print('CSV总列数:', len(df.columns))
print('列名:', list(df.columns))
