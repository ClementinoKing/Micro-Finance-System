-- Create an RPC function to get user profile
-- This function allows users to fetch their own profile securely
-- Run this in your Supabase SQL Editor

CREATE OR REPLACE FUNCTION get_user_profile(user_id UUID)
RETURNS TABLE (
  id UUID,
  name TEXT,
  email TEXT,
  role TEXT,
  credit_officer_loan_type TEXT,
  status TEXT
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only allow users to fetch their own profile
  IF auth.uid() = user_id THEN
    RETURN QUERY
    SELECT 
      u.id,
      u.name,
      u.email,
      u.role,
      u.credit_officer_loan_type,
      u.status
    FROM users u
    WHERE u.id = user_id
      AND u.deleted_at IS NULL;
  ELSE
    RAISE EXCEPTION 'Unauthorized: You can only fetch your own profile';
  END IF;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_user_profile(UUID) TO authenticated;

-- Create an RPC function to update user profile
-- This function allows users to update their own profile securely
-- Run this in your Supabase SQL Editor

CREATE OR REPLACE FUNCTION update_user_profile(
  user_id UUID,
  new_name TEXT
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  email TEXT,
  role TEXT,
  credit_officer_loan_type TEXT,
  status TEXT
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only allow users to update their own profile
  IF auth.uid() = user_id THEN
    -- Update the user's name
    UPDATE users
    SET 
      name = new_name,
      updated_at = NOW()
    WHERE id = user_id
      AND deleted_at IS NULL;
    
    -- Return the updated profile
    RETURN QUERY
    SELECT 
      u.id,
      u.name,
      u.email,
      u.role,
      u.credit_officer_loan_type,
      u.status
    FROM users u
    WHERE u.id = user_id
      AND u.deleted_at IS NULL;
  ELSE
    RAISE EXCEPTION 'Unauthorized: You can only update your own profile';
  END IF;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION update_user_profile(UUID, TEXT) TO authenticated;
