/// <reference types="google.maps" />

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { X, Navigation } from 'lucide-react';
import { cn } from '@/lib/utils';

declare global {
  interface Window {
    google: typeof google;
    initMap?: () => void;
  }
}

interface GoogleMapLocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  onLocationChange: (lat: number | null, lng: number | null) => void;
  onAddressChange?: (address: string) => void;
  disabled?: boolean;
  className?: string;
}

export function GoogleMapLocationPicker({
  latitude,
  longitude,
  address: _address,
  onLocationChange,
  onAddressChange,
  disabled = false,
  className,
}: GoogleMapLocationPickerProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const geocoderRef = useRef<google.maps.Geocoder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isScriptLoaded, setIsScriptLoaded] = useState(false);
  const [isCapturingLocation, setIsCapturingLocation] = useState(false);

  // Load Google Maps script
  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    
    if (!apiKey) {
      console.warn('Google Maps API key not found. Please set VITE_GOOGLE_MAPS_API_KEY in your .env file');
      setIsLoading(false);
      return;
    }

    // Check if script is already loaded and fully initialized
    if (window.google && window.google.maps && window.google.maps.Map) {
      setIsScriptLoaded(true);
      setIsLoading(false);
      return;
    }

    // Check if script is already being loaded
    const existingScript = document.querySelector(`script[src*="maps.googleapis.com"]`);
    if (existingScript) {
      // Wait for the script to load and verify maps API is available
      const checkMapsLoaded = setInterval(() => {
        if (window.google && window.google.maps && window.google.maps.Map) {
          clearInterval(checkMapsLoaded);
          setIsScriptLoaded(true);
          setIsLoading(false);
        }
      }, 100);

      // Timeout after 10 seconds
      setTimeout(() => {
        clearInterval(checkMapsLoaded);
        if (!window.google || !window.google.maps || !window.google.maps.Map) {
          console.error('Google Maps script loaded but API not available');
          setIsLoading(false);
        }
      }, 10000);

      return () => clearInterval(checkMapsLoaded);
    }

    // Load the script - use onload instead of callback to avoid timing issues
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&loading=async`;
    script.async = true;
    script.defer = true;
    
    script.onload = () => {
      // Wait a bit for Google Maps to fully initialize
      const checkMapsReady = setInterval(() => {
        if (window.google && window.google.maps && window.google.maps.Map) {
          clearInterval(checkMapsReady);
          setIsScriptLoaded(true);
          setIsLoading(false);
        }
      }, 50);

      // Timeout after 10 seconds
      setTimeout(() => {
        clearInterval(checkMapsReady);
        if (window.google && window.google.maps && window.google.maps.Map) {
          setIsScriptLoaded(true);
          setIsLoading(false);
        } else {
          console.error('Google Maps script loaded but API not available');
          setIsLoading(false);
        }
      }, 10000);
    };
    
    script.onerror = () => {
      console.error('Failed to load Google Maps script');
      setIsLoading(false);
    };

    document.head.appendChild(script);

    return () => {
      // Cleanup: script removal is handled by browser
    };
  }, []);

  // Initialize map when script is loaded
  useEffect(() => {
    if (!isScriptLoaded || !window.google || !window.google.maps || !window.google.maps.Map) {
      return;
    }

    // Ensure mapRef element exists and is mounted
    if (!mapRef.current) {
      return;
    }

    // Double-check that the element is actually in the DOM
    if (!mapRef.current.isConnected) {
      return;
    }

    // Use requestAnimationFrame to ensure DOM is fully ready
    const initMap = () => {
      if (!mapRef.current || !window.google?.maps?.Map) {
        return;
      }

      const defaultCenter: google.maps.LatLngLiteral = latitude && longitude
        ? { lat: latitude, lng: longitude }
        : { lat: -13.9626, lng: 33.7741 }; // Default to Malawi center

      // Initialize map with error handling
      let map: google.maps.Map;
      try {
        map = new window.google.maps.Map(mapRef.current!, {
          center: defaultCenter,
          zoom: latitude && longitude ? 15 : 6,
          mapTypeControl: true,
          streetViewControl: true,
          fullscreenControl: true,
        });
      } catch (error) {
        console.error('Failed to initialize Google Maps:', error);
        setIsLoading(false);
        return;
      }

      mapInstanceRef.current = map;

      // Initialize geocoder
      geocoderRef.current = new window.google.maps.Geocoder();

    // Add marker if coordinates exist
    if (latitude && longitude) {
      const marker = new window.google.maps.Marker({
        position: { lat: latitude, lng: longitude },
        map: map,
        draggable: !disabled,
        title: 'Client Location',
      });

      markerRef.current = marker;

      // Listen to marker drag events
      marker.addListener('dragend', () => {
        const position = marker.getPosition();
        if (position) {
          const lat = position.lat();
          const lng = position.lng();
          onLocationChange(lat, lng);
          
          // Reverse geocode to update address
          if (geocoderRef.current) {
            geocoderRef.current.geocode(
              { location: { lat, lng } },
              (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
                if (status === 'OK' && results && results[0] && onAddressChange) {
                  onAddressChange(results[0].formatted_address);
                }
              }
            );
          }
        }
      });
    }

    // Add click listener to map
    map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (disabled) return;
      
      const lat = e.latLng?.lat();
      const lng = e.latLng?.lng();
      
      if (lat !== undefined && lng !== undefined) {
        onLocationChange(lat, lng);
        
        // Update marker position
        if (markerRef.current) {
          markerRef.current.setPosition({ lat, lng });
        } else {
          // Create new marker
          const marker = new window.google.maps.Marker({
            position: { lat, lng },
            map: map,
            draggable: !disabled,
            title: 'Client Location',
          });
          markerRef.current = marker;
          
          // Add drag listener
          marker.addListener('dragend', () => {
            const position = marker.getPosition();
            if (position) {
              const markerLat = position.lat();
              const markerLng = position.lng();
              onLocationChange(markerLat, markerLng);
              
              // Reverse geocode
              if (geocoderRef.current) {
                geocoderRef.current.geocode(
                  { location: { lat: markerLat, lng: markerLng } },
                  (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
                    if (status === 'OK' && results && results[0] && onAddressChange) {
                      onAddressChange(results[0].formatted_address);
                    }
                  }
                );
              }
            }
          });
        }
        
        // Reverse geocode to update address
        if (geocoderRef.current) {
          geocoderRef.current.geocode(
            { location: { lat, lng } },
            (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
              if (status === 'OK' && results && results[0] && onAddressChange) {
                onAddressChange(results[0].formatted_address);
              }
            }
          );
        }
      }
    });
    };

    // Use requestAnimationFrame to ensure DOM is ready (double RAF for better reliability)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        initMap();
      });
    });

    // Cleanup
    return () => {
      if (markerRef.current) {
        markerRef.current.setMap(null);
      }
    };
  }, [isScriptLoaded, disabled, onLocationChange, onAddressChange, latitude, longitude]);

  // Update map center and marker when coordinates change externally
  useEffect(() => {
    if (!mapInstanceRef.current || !isScriptLoaded) return;

    if (latitude && longitude) {
      const position = { lat: latitude, lng: longitude };
      
      // Update map center
      mapInstanceRef.current.setCenter(position);
      mapInstanceRef.current.setZoom(15);
      
      // Update or create marker
      if (markerRef.current) {
        markerRef.current.setPosition(position);
      } else {
        const marker = new window.google.maps.Marker({
          position: position,
          map: mapInstanceRef.current,
          draggable: !disabled,
          title: 'Client Location',
        });
        markerRef.current = marker;
        
        // Add drag listener
        marker.addListener('dragend', () => {
          const markerPosition = marker.getPosition();
          if (markerPosition) {
            const markerLat = markerPosition.lat();
            const markerLng = markerPosition.lng();
            onLocationChange(markerLat, markerLng);
            
            // Reverse geocode
            if (geocoderRef.current) {
              geocoderRef.current.geocode(
                { location: { lat: markerLat, lng: markerLng } },
                (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
                  if (status === 'OK' && results && results[0] && onAddressChange) {
                    onAddressChange(results[0].formatted_address);
                  }
                }
              );
            }
          }
        });
      }
    } else {
      // Remove marker if no coordinates
      if (markerRef.current) {
        markerRef.current.setMap(null);
        markerRef.current = null;
      }
    }
  }, [latitude, longitude, isScriptLoaded, disabled, onLocationChange, onAddressChange]);



  const handleClearLocation = () => {
    onLocationChange(null, null);
    if (markerRef.current) {
      markerRef.current.setMap(null);
      markerRef.current = null;
    }
  };

  const updateLocationOnMap = (lat: number, lng: number, accuracy?: number) => {
    // Update location
    onLocationChange(lat, lng);

    // Update map center and zoom
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setCenter({ lat, lng });
      mapInstanceRef.current.setZoom(17);
    }

    // Update or create marker
    if (markerRef.current) {
      markerRef.current.setPosition({ lat, lng });
      if (accuracy !== undefined) {
        markerRef.current.setTitle(`Your Current Location (Accuracy: ${Math.round(accuracy)}m)`);
      }
    } else {
      const marker = new window.google.maps.Marker({
        position: { lat, lng },
        map: mapInstanceRef.current!,
        draggable: !disabled,
        title: accuracy !== undefined ? `Your Current Location (Accuracy: ${Math.round(accuracy)}m)` : 'Your Current Location',
      });
      markerRef.current = marker;

      // Add drag listener
      marker.addListener('dragend', () => {
        const markerPosition = marker.getPosition();
        if (markerPosition) {
          const markerLat = markerPosition.lat();
          const markerLng = markerPosition.lng();
          onLocationChange(markerLat, markerLng);

          // Reverse geocode
          if (geocoderRef.current) {
            geocoderRef.current.geocode(
              { location: { lat: markerLat, lng: markerLng } },
              (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
                if (status === 'OK' && results && results[0] && onAddressChange) {
                  onAddressChange(results[0].formatted_address);
                }
              }
            );
          }
        }
      });
    }

    // Reverse geocode to update address
    if (geocoderRef.current) {
      geocoderRef.current.geocode(
        { location: { lat, lng } },
        (results: google.maps.GeocoderResult[] | null, status: google.maps.GeocoderStatus) => {
          if (status === 'OK' && results && results[0] && onAddressChange) {
            onAddressChange(results[0].formatted_address);
          }
        }
      );
    }
  };

  const handleCaptureLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    setIsCapturingLocation(true);

    // Strategy: Get quick initial position, then refine if needed
    // First, try to get a position quickly (5 second timeout, allow cached data)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        // Update immediately with initial position
        updateLocationOnMap(lat, lng, accuracy);

        // If accuracy is poor (> 100m), try to refine it
        if (accuracy > 100) {
          // Try once more with high accuracy settings for refinement
          navigator.geolocation.getCurrentPosition(
            (refinedPosition) => {
              const refinedLat = refinedPosition.coords.latitude;
              const refinedLng = refinedPosition.coords.longitude;
              const refinedAccuracy = refinedPosition.coords.accuracy;

              // Only update if we got better accuracy
              if (refinedAccuracy < accuracy) {
                updateLocationOnMap(refinedLat, refinedLng, refinedAccuracy);
              }
              setIsCapturingLocation(false);
            },
            () => {
              // If refinement fails, keep the initial position
              setIsCapturingLocation(false);
            },
            {
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 0,
            }
          );
        } else {
          setIsCapturingLocation(false);
        }
      },
      (_error) => {
        // If quick method fails, try with high accuracy
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;
            const accuracy = position.coords.accuracy;
            updateLocationOnMap(lat, lng, accuracy);
            setIsCapturingLocation(false);
          },
          (error) => {
            setIsCapturingLocation(false);
            let errorMessage = 'Failed to capture location. ';
            switch (error.code) {
              case error.PERMISSION_DENIED:
                errorMessage += 'Location access denied by user.';
                break;
              case error.POSITION_UNAVAILABLE:
                errorMessage += 'Location information unavailable.';
                break;
              case error.TIMEOUT:
                errorMessage += 'Location request timed out.';
                break;
              default:
                errorMessage += 'An unknown error occurred.';
                break;
            }
            alert(errorMessage);
          },
          {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0,
          }
        );
      },
      {
        enableHighAccuracy: false, // Start with faster, less accurate method
        timeout: 5000, // Quick timeout for initial position
        maximumAge: 60000, // Allow cached data up to 1 minute old for speed
      }
    );
  };

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return (
      <div className={cn('p-4 border border-dashed rounded-lg bg-muted/50', className)}>
        <p className="text-sm text-muted-foreground">
          Google Maps API key not configured. Please set VITE_GOOGLE_MAPS_API_KEY in your .env file to enable location selection.
        </p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-3', className)}>
      <Field>
        <div className="flex items-center justify-between">
          <FieldLabel>Location</FieldLabel>
          {latitude && longitude && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearLocation}
              disabled={disabled}
              className="h-6 px-2 text-xs"
            >
              <X className="h-3 w-3 mr-1" />
              Clear
            </Button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={handleCaptureLocation}
          disabled={disabled || isLoading || isCapturingLocation}
          className="w-full"
        >
          <Navigation className={cn('h-4 w-4 mr-2', isCapturingLocation && 'animate-spin')} />
          {isCapturingLocation ? 'Capturing Location...' : 'Capture My Location'}
        </Button>
      </Field>

      <div className="relative">
        <div
          ref={mapRef}
          className={cn(
            'w-full h-64 rounded-lg border overflow-hidden',
            isLoading && 'bg-muted animate-pulse'
          )}
          style={{ minHeight: '256px' }}
        />
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/50">
            <p className="text-sm text-muted-foreground">Loading map...</p>
          </div>
        )}
        {!isLoading && latitude && longitude && (
          <div className="absolute top-2 left-2 bg-background/90 backdrop-blur-sm px-2 py-1 rounded text-xs">
            <span className="font-medium">Lat:</span> {latitude.toFixed(6)},{' '}
            <span className="font-medium">Lng:</span> {longitude.toFixed(6)}
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Click the button above to capture your current location, or click on the map to set a location manually. You can drag the marker to adjust the position.
      </p>
    </div>
  );
}
