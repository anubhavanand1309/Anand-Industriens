-- Run once in psql (connected to anands_industries): \i 'path/to/add_services.sql'
ALTER TABLE services ADD COLUMN IF NOT EXISTS category TEXT;

UPDATE services SET category = 'Electrical & Plumbing'   WHERE name IN ('Plumber', 'Electrician');
UPDATE services SET category = 'Interiors & Finishing'   WHERE name = 'Carpenter';

INSERT INTO services (name, category) VALUES
  -- Construction & Structure
  ('Mason', 'Construction & Structure'), ('Bar Bender / Steel Fixer', 'Construction & Structure'),
  ('Shuttering Carpenter', 'Construction & Structure'), ('Plasterer', 'Construction & Structure'),
  ('Tile & Flooring Fitter', 'Construction & Structure'), ('Waterproofing Specialist', 'Construction & Structure'),
  ('Welder', 'Construction & Structure'), ('Roofing Worker', 'Construction & Structure'),
  ('Glass & Window Fitter', 'Construction & Structure'), ('Aluminium & Grill Fabricator', 'Construction & Structure'),
  -- Interiors & Finishing
  ('Painter', 'Interiors & Finishing'), ('False Ceiling Installer', 'Interiors & Finishing'),
  ('Wallpaper Installer', 'Interiors & Finishing'), ('Modular Kitchen Installer', 'Interiors & Finishing'),
  ('Furniture Polisher', 'Interiors & Finishing'), ('Upholsterer', 'Interiors & Finishing'),
  ('Curtain & Blinds Installer', 'Interiors & Finishing'),
  -- Electrical & Plumbing
  ('Solar Panel Installer', 'Electrical & Plumbing'), ('CCTV & Security Installer', 'Electrical & Plumbing'),
  ('Inverter & Battery Technician', 'Electrical & Plumbing'), ('Borewell & Motor Pump Technician', 'Electrical & Plumbing'),
  -- Appliance Repair & Service
  ('AC Service & Repair', 'Appliance Repair & Service'), ('Refrigerator Repair', 'Appliance Repair & Service'),
  ('Washing Machine Repair', 'Appliance Repair & Service'), ('Geyser Repair', 'Appliance Repair & Service'),
  ('Kitchen Chimney Cleaning & Repair', 'Appliance Repair & Service'), ('RO Water Purifier Service', 'Appliance Repair & Service'),
  ('Microwave & Oven Repair', 'Appliance Repair & Service'), ('TV Repair', 'Appliance Repair & Service'),
  -- Cleaning & Pest Control
  ('Home Deep Cleaning', 'Cleaning & Pest Control'), ('Kitchen Cleaning', 'Cleaning & Pest Control'),
  ('Bathroom Cleaning', 'Cleaning & Pest Control'), ('Sofa & Carpet Cleaning', 'Cleaning & Pest Control'),
  ('Water Tank Cleaning', 'Cleaning & Pest Control'), ('Pest Control', 'Cleaning & Pest Control'),
  -- Outdoors
  ('Gardener', 'Outdoors'), ('Paver & Outdoor Flooring', 'Outdoors')
ON CONFLICT (name) DO NOTHING;

SELECT category, count(*) FROM services GROUP BY category ORDER BY category;
