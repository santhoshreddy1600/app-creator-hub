import { useState, useEffect, useRef, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MapPin, Search, Loader2 } from "lucide-react";

interface GoogleMapsLocationPickerProps {
  value: string;
  onChange: (location: string, coordinates?: { lat: number; lng: number }) => void;
  placeholder?: string;
}

declare global {
  interface Window {
    google: any;
    initGoogleMaps: () => void;
  }
}

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";

export const GoogleMapsLocationPicker = ({
  value,
  onChange,
  placeholder = "Search location...",
}: GoogleMapsLocationPickerProps) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const autocompleteService = useRef<any>(null);
  const placesService = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load Google Maps script
  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) {
      console.warn("Google Maps API key not configured");
      return;
    }

    if (window.google?.maps) {
      setIsLoaded(true);
      return;
    }

    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => setIsLoaded(true);
    document.head.appendChild(script);

    return () => {
      // Cleanup if needed
    };
  }, []);

  // Initialize map
  useEffect(() => {
    if (!isLoaded || !mapRef.current || !window.google) return;

    const defaultCenter = { lat: 17.385044, lng: 78.486671 }; // Hyderabad

    mapInstance.current = new window.google.maps.Map(mapRef.current, {
      center: defaultCenter,
      zoom: 12,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    markerRef.current = new window.google.maps.Marker({
      map: mapInstance.current,
      draggable: true,
    });

    // Initialize services
    autocompleteService.current = new window.google.maps.places.AutocompleteService();
    placesService.current = new window.google.maps.places.PlacesService(mapInstance.current);

    // Handle marker drag
    markerRef.current.addListener("dragend", () => {
      const position = markerRef.current.getPosition();
      if (position) {
        const geocoder = new window.google.maps.Geocoder();
        geocoder.geocode({ location: position }, (results: any, status: any) => {
          if (status === "OK" && results[0]) {
            onChange(results[0].formatted_address, {
              lat: position.lat(),
              lng: position.lng(),
            });
          }
        });
      }
    });

    // Handle map click
    mapInstance.current.addListener("click", (e: any) => {
      const position = e.latLng;
      markerRef.current.setPosition(position);
      
      const geocoder = new window.google.maps.Geocoder();
      geocoder.geocode({ location: position }, (results: any, status: any) => {
        if (status === "OK" && results[0]) {
          onChange(results[0].formatted_address, {
            lat: position.lat(),
            lng: position.lng(),
          });
        }
      });
    });
  }, [isLoaded, onChange]);

  const handleSearch = useCallback((searchText: string) => {
    onChange(searchText);
    
    if (!searchText || searchText.length < 3 || !autocompleteService.current) {
      setSuggestions([]);
      return;
    }

    setLoading(true);
    autocompleteService.current.getPlacePredictions(
      {
        input: searchText,
        componentRestrictions: { country: "in" },
      },
      (predictions: any, status: any) => {
        setLoading(false);
        if (status === window.google.maps.places.PlacesServiceStatus.OK && predictions) {
          setSuggestions(predictions);
          setShowSuggestions(true);
        } else {
          setSuggestions([]);
        }
      }
    );
  }, [onChange]);

  const handleSelectPlace = (placeId: string, description: string) => {
    setShowSuggestions(false);
    setSuggestions([]);
    
    if (!placesService.current) return;

    placesService.current.getDetails(
      { placeId, fields: ["geometry", "formatted_address"] },
      (place: any, status: any) => {
        if (status === window.google.maps.places.PlacesServiceStatus.OK && place) {
          const location = place.geometry.location;
          
          onChange(place.formatted_address || description, {
            lat: location.lat(),
            lng: location.lng(),
          });

          if (mapInstance.current && markerRef.current) {
            mapInstance.current.setCenter(location);
            mapInstance.current.setZoom(15);
            markerRef.current.setPosition(location);
          }
        }
      }
    );
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="space-y-2">
        <div className="relative">
          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="pl-10"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Add VITE_GOOGLE_MAPS_API_KEY to enable map features
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={value}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
          placeholder={placeholder}
          className="pl-10 pr-10"
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
        )}
        
        {/* Suggestions dropdown */}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-md shadow-lg max-h-60 overflow-y-auto">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.place_id}
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent flex items-start gap-2"
                onClick={() => handleSelectPlace(suggestion.place_id, suggestion.description)}
              >
                <MapPin className="h-4 w-4 mt-0.5 flex-shrink-0 text-muted-foreground" />
                <span className="line-clamp-2">{suggestion.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      
      {/* Map container */}
      {isLoaded && (
        <div
          ref={mapRef}
          className="w-full h-48 rounded-lg border border-border"
        />
      )}
      {!isLoaded && GOOGLE_MAPS_API_KEY && (
        <div className="w-full h-48 rounded-lg border border-border flex items-center justify-center bg-muted">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
    </div>
  );
};
