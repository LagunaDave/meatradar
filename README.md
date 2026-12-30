# Meat Radar price job
Every 12 hours GitHub runs scripts/pull_prices.mjs, which reads each seller's Shopify feed and saves data/data.json.
Sellers live in scripts/sellers.json. The run log shows which sellers failed. If fewer than 20 products come back, the old data stays.
