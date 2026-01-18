-- Add latitude and longitude columns to clients table
-- These columns will store the geographic coordinates of the client's address

ALTER TABLE public.clients
ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION NULL,
ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION NULL;

-- Add comment to columns for documentation
COMMENT ON COLUMN public.clients.latitude IS 'Geographic latitude coordinate of client address';
COMMENT ON COLUMN public.clients.longitude IS 'Geographic longitude coordinate of client address';

-- Create index for location-based queries (useful for finding clients near a location)
CREATE INDEX IF NOT EXISTS idx_clients_location ON public.clients USING GIST (
  POINT(longitude, latitude)
) WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

-- Note: The GIST index requires the btree_gist extension if not already enabled
-- Run this if you get an error about the extension:
-- CREATE EXTENSION IF NOT EXISTS btree_gist;
