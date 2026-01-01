import { serve } from "https://deno.land/std@0.170.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft: inputSqft, bhk, facing, width, length, floors } = await req.json();
    
    // Validate inputs
    if (!planId || typeof planId !== 'string') {
      return new Response(
        JSON.stringify({ error: "Invalid plan ID", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!inputSqft || typeof inputSqft !== 'number' || inputSqft < 100 || inputSqft > 10000) {
      return new Response(
        JSON.stringify({ error: "Square feet must be between 100 and 10,000", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    // Calculate per-floor sqft - user enters per floor sqft, total is sqft * floors
    const sqftPerFloor = inputSqft;
    const totalSqft = inputSqft * floors;
    console.log(`Input sqft: ${inputSqft}, Floors: ${floors}, Per floor sqft: ${sqftPerFloor}, Total sqft: ${totalSqft}`);

    if (!bhk || typeof bhk !== 'number' || bhk < 1 || bhk > 10) {
      return new Response(
        JSON.stringify({ error: "BHK must be between 1 and 10", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const validFacings = ['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'];
    if (!facing || !validFacings.includes(facing.toLowerCase())) {
      return new Response(
        JSON.stringify({ error: "Invalid facing direction", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!floors || typeof floors !== 'number' || floors < 1 || floors > 5) {
      return new Response(
        JSON.stringify({ error: "Floors must be between 1 and 5", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ error: "Gemini API key not configured", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Fetch floor configurations and vasthu config from database
    const { data: planData, error: planError } = await supabaseClient
      .from("architect_plans")
      .select("floor_configurations, vasthu_config")
      .eq("id", planId)
      .single();

    const floorConfigurations = planData?.floor_configurations || [];
    const vasthuConfig = planData?.vasthu_config || null;

    console.log("Floor configurations:", JSON.stringify(floorConfigurations));
    console.log("Vasthu config:", JSON.stringify(vasthuConfig));
    
    // Define floor names
    const floorNames = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
    
    // Smart BHK distribution that considers parking floors, overrides, and even distribution
    const calculateSmartBedroomDistribution = (totalBhk: number, totalFloors: number, floorConfigs: any[]) => {
      const distribution: number[] = [];
      
      // Identify which floors are parking/non-residential
      const parkingFloors: number[] = [];
      const residentialFloors: number[] = [];
      
      for (let i = 0; i < totalFloors; i++) {
        const purpose = floorConfigs[i]?.purpose || '';
        if (purpose === 'parking' || purpose === 'terrace' || purpose === 'storage') {
          parkingFloors.push(i);
        } else {
          residentialFloors.push(i);
        }
      }
      
      console.log(`Parking floors: ${parkingFloors}, Residential floors: ${residentialFloors}`);
      
      // If only 1 floor total
      if (totalFloors === 1) {
        const override = floorConfigs[0]?.bhkOverride;
        distribution.push(override !== null && override !== undefined && override > 0 ? override : totalBhk);
        return distribution;
      }
      
      // Calculate overrides first
      let totalOverrides = 0;
      const hasOverride: boolean[] = [];
      for (let i = 0; i < totalFloors; i++) {
        const override = floorConfigs[i]?.bhkOverride;
        if (override !== null && override !== undefined && override > 0) {
          hasOverride.push(true);
          totalOverrides += override;
        } else {
          hasOverride.push(false);
        }
      }
      
      console.log(`Total overrides: ${totalOverrides}, Has overrides: ${hasOverride}`);
      
      // Remaining BHK to distribute automatically
      const remainingBhk = Math.max(0, totalBhk - totalOverrides);
      const floorsWithoutOverride = residentialFloors.filter(floorIdx => !hasOverride[floorIdx] && !parkingFloors.includes(floorIdx));
      
      const numAutoFloors = floorsWithoutOverride.length;
      const basePerFloor = numAutoFloors > 0 ? Math.floor(remainingBhk / numAutoFloors) : 0;
      const extraBedrooms = numAutoFloors > 0 ? remainingBhk % numAutoFloors : 0;
      
      let autoDistributedIndex = 0;
      for (let i = 0; i < totalFloors; i++) {
        if (parkingFloors.includes(i)) {
          // Parking floor gets 0 bedrooms
          distribution.push(0);
        } else if (hasOverride[i]) {
          // Use the manual override
          distribution.push(floorConfigs[i].bhkOverride);
        } else {
          // Auto distribute remaining
          const extraForThisFloor = autoDistributedIndex < extraBedrooms ? 1 : 0;
          const bedroomsForFloor = basePerFloor + extraForThisFloor;
          distribution.push(Math.max(0, bedroomsForFloor));
          autoDistributedIndex++;
        }
      }
      
      console.log(`Smart BHK Distribution: ${totalBhk} BHK across ${totalFloors} floors = [${distribution.join(', ')}]`);
      return distribution;
    };
    
    const bedroomDistribution = calculateSmartBedroomDistribution(bhk, floors, floorConfigurations);
    console.log(`BHK Distribution across ${floors} floors:`, bedroomDistribution);

    const getRoomDistribution = (totalBhk: number, totalFloors: number, floorIndex: number, floorConfigs: any[]) => {
      const bedroomsForThisFloor = bedroomDistribution[floorIndex];
      const floorPurpose = floorConfigs[floorIndex]?.purpose || '';
      const isParking = floorPurpose === 'parking';
      const isTerrace = floorPurpose === 'terrace';
      const isStorage = floorPurpose === 'storage';
      const isNonResidential = isParking || isTerrace || isStorage;
      
      // Find first residential floor for kitchen placement
      const firstResidentialFloor = floorConfigs.findIndex((c: any, i: number) => {
        const p = c?.purpose || '';
        return p !== 'parking' && p !== 'terrace' && p !== 'storage';
      });
      
      if (totalFloors === 1) {
        return {
          bedrooms: totalBhk,
          hasKitchen: !isNonResidential,
          hasLivingRoom: !isNonResidential,
          hasDiningArea: !isNonResidential,
          hasStairsUp: false,
          hasStairsDown: false,
          bathrooms: isNonResidential ? 0 : Math.ceil(totalBhk / 2) + 1
        };
      }
      
      // Kitchen goes on first residential floor
      const hasKitchen = floorIndex === firstResidentialFloor && !isNonResidential;
      
      if (isNonResidential) {
        return {
          bedrooms: 0,
          hasKitchen: false,
          hasLivingRoom: false,
          hasDiningArea: false,
          hasStairsUp: floorIndex < totalFloors - 1,
          hasStairsDown: floorIndex > 0,
          bathrooms: isParking ? 0 : 1
        };
      }
      
      return {
        bedrooms: bedroomsForThisFloor,
        hasKitchen: hasKitchen,
        hasLivingRoom: floorIndex === firstResidentialFloor || bedroomsForThisFloor >= 2,
        hasDiningArea: hasKitchen,
        hasStairsUp: floorIndex < totalFloors - 1,
        hasStairsDown: floorIndex > 0,
        bathrooms: Math.max(1, Math.ceil(bedroomsForThisFloor / 2))
      };
    };

    const generateFloorPrompt = (floorIndex: number, totalFloors: number) => {
      const floorName = floorNames[floorIndex];
      const distribution = getRoomDistribution(bhk, totalFloors, floorIndex, floorConfigurations);
      
      // Get floor-specific configuration if available
      const floorConfig = floorConfigurations[floorIndex] || null;
      
      const plotWidth = width || Math.round(Math.sqrt(sqftPerFloor * 1.2));
      const plotLength = length || Math.round(sqftPerFloor / plotWidth);
      
      // Calculate realistic room dimensions based on plot size
      const masterW = Math.round(plotWidth * 0.35);
      const masterL = Math.round(plotLength * 0.35);
      const livingW = Math.round(plotWidth * 0.3);
      const livingL = Math.round(plotLength * 0.28);
      const bedroomW = Math.round(plotWidth * 0.25);
      const bedroomL = Math.round(plotLength * 0.25);
      const kitchenW = Math.round(plotWidth * 0.28);
      const kitchenL = Math.round(plotLength * 0.25);
      const diningW = Math.round(plotWidth * 0.25);
      const diningL = Math.round(plotLength * 0.28);
      const bathW = 10;
      const bathL = 5;
      const balconyW = 14;
      const balconyL = 8;
      
      // Build room list with exact dimensions
      let roomsWithDimensions = [];
      let bedroomCounter = 1;
      
      // Map floor purpose to room configuration
      const purposeLabels: Record<string, string> = {
        'parking': 'PARKING AREA',
        'single_room': 'SINGLE ROOM',
        '1bhk': '1 BHK UNIT',
        '2bhk': '2 BHK UNIT',
        '3bhk': '3 BHK UNIT',
        'office': 'OFFICE SPACE',
        'commercial': 'COMMERCIAL SPACE',
        'storage': 'STORAGE AREA',
        'terrace': 'TERRACE'
      };
      
      const featureLabels: Record<string, string> = {
        'home_theater': 'HOME THEATER',
        'entertainment': 'ENTERTAINMENT ROOM',
        'gym': 'GYM / FITNESS ROOM',
        'smart_home': 'SMART HOME CONTROL CENTER',
        'home_office': 'HOME OFFICE',
        'library': 'LIBRARY / STUDY',
        'game_room': 'GAME ROOM',
        'wine_cellar': 'WINE CELLAR',
        'spa': 'SPA / SAUNA',
        'pool': 'SWIMMING POOL',
        'garden': 'INDOOR GARDEN',
        'servant_quarter': 'SERVANT QUARTER'
      };
      
      // Handle special floor purposes
      if (floorConfig?.purpose === 'parking') {
        roomsWithDimensions.push(`PARKING AREA (${plotWidth}x${plotLength})`);
        roomsWithDimensions.push('SECURITY CABIN');
        // Add features if any
        if (floorConfig?.features?.length > 0) {
          floorConfig.features.forEach((feature: string) => {
            if (featureLabels[feature]) {
              roomsWithDimensions.push(featureLabels[feature]);
            }
          });
        }
      } else if (floorConfig?.purpose === 'terrace') {
        roomsWithDimensions.push(`OPEN TERRACE (${plotWidth}x${plotLength})`);
        roomsWithDimensions.push('TERRACE GARDEN');
        // Add features if any
        if (floorConfig?.features?.length > 0) {
          floorConfig.features.forEach((feature: string) => {
            if (featureLabels[feature]) {
              roomsWithDimensions.push(featureLabels[feature]);
            }
          });
        }
      } else if (floorConfig?.purpose === 'office' || floorConfig?.purpose === 'commercial') {
        roomsWithDimensions.push(`MAIN HALL (${livingW}x${livingL})`);
        roomsWithDimensions.push(`MEETING ROOM (${bedroomW}x${bedroomL})`);
        roomsWithDimensions.push(`OFFICE CABIN (${bedroomW}x${bedroomL})`);
        roomsWithDimensions.push('RECEPTION');
        roomsWithDimensions.push(`BATHROOM (${bathW}x${bathL})`);
        // Add features if any
        if (floorConfig?.features?.length > 0) {
          floorConfig.features.forEach((feature: string) => {
            if (featureLabels[feature]) {
              roomsWithDimensions.push(featureLabels[feature]);
            }
          });
        }
      } else {
        // Standard residential floor layout
        // Master bedroom first
        if (distribution.bedrooms > 0) {
          roomsWithDimensions.push(`MASTER BEDROOM ${bedroomCounter} (${masterW}x${masterL})`);
          bedroomCounter++;
        }
        
        // Living room
        if (distribution.hasLivingRoom) {
          roomsWithDimensions.push(`LIVING ROOM (${livingW}x${livingL})`);
        }
        
        // Additional bedrooms
        for (let b = 1; b < distribution.bedrooms; b++) {
          roomsWithDimensions.push(`BEDROOM ${bedroomCounter} (${bedroomW}x${bedroomL})`);
          bedroomCounter++;
        }
        
        // Kitchen and dining
        if (distribution.hasKitchen) {
          roomsWithDimensions.push(`KITCHEN (${kitchenW}x${kitchenL})`);
          roomsWithDimensions.push(`DINING (${diningW}x${diningL})`);
        }
        
        // Bathrooms
        for (let bath = 0; bath < distribution.bathrooms; bath++) {
          roomsWithDimensions.push(`BATHROOM (${bathW}x${bathL})`);
        }
        
        // Balconies
        const balconyCount = Math.min(4, distribution.bedrooms + 1);
        for (let bal = 0; bal < balconyCount; bal++) {
          roomsWithDimensions.push(`BALCONY (${balconyW}x${balconyL})`);
        }
        
        // Add advanced features if specified
        if (floorConfig?.features?.length > 0) {
          floorConfig.features.forEach((feature: string) => {
            if (featureLabels[feature]) {
              roomsWithDimensions.push(featureLabels[feature]);
            }
          });
        }
      }
      
      // Build Vasthu placement instructions - ALWAYS apply Vasthu principles automatically
      let vasthuInstructions = '';
      const entrancePosition = vasthuConfig?.entrancePosition || facing;
      const secondaryEntrance = vasthuConfig?.secondaryEntrance || '';
      const hasLift = vasthuConfig?.hasLift || false;
      
      // Calculate lift position (opposite to main entrance)
      const getOppositeDirection = (dir: string): string => {
        const opposites: Record<string, string> = {
          'north': 'south', 'south': 'north',
          'east': 'west', 'west': 'east',
          'northeast': 'southwest', 'southwest': 'northeast',
          'northwest': 'southeast', 'southeast': 'northwest'
        };
        return opposites[dir.toLowerCase()] || 'south';
      };
      const liftPosition = getOppositeDirection(entrancePosition);
      
      // Auto-generate Vasthu-compliant room placements based on facing direction
      const getAutoVasthuPlacements = (facingDir: string): string => {
        const facingLower = facingDir.toLowerCase();
        
        // Core Vasthu principles that apply to all directions
        const corePrinciples = [
          'Kitchen MUST be in SOUTHEAST corner (Agni/Fire direction)',
          'Master Bedroom in SOUTHWEST corner (stability and prosperity)',
          'Pooja/Prayer room in NORTHEAST corner (Ishaan/divine corner)',
          'Living room in NORTH or EAST side (positive energy flow)',
          'Dining area in WEST side near kitchen',
          'Bathrooms in NORTHWEST corner (Vayu/Wind direction)',
          'Staircase in SOUTH or WEST (never in center or northeast)',
          'Store room in SOUTHWEST or SOUTH',
          'Study/Home office in EAST or NORTH (wisdom and clarity)',
          'Water elements (tank/borewell) in NORTHEAST'
        ];
        
        // Direction-specific recommendations
        const directionSpecific: Record<string, string[]> = {
          'north': [
            'Main entrance in NORTH brings prosperity and wealth',
            'Keep NORTH side open with more windows for positive energy',
            'Heavy furniture should be in SOUTH and WEST'
          ],
          'south': [
            'South-facing needs Vasthu corrections - add more plants in NORTH',
            'Keep heavy items in SOUTH for stability',
            'Main entrance should have threshold and auspicious symbols'
          ],
          'east': [
            'EAST facing is most auspicious - sunrise energy entry',
            'Keep EAST side open with large windows',
            'Morning sunlight should reach living areas'
          ],
          'west': [
            'WEST facing good for business/commercial',
            'Evening sun energy - suitable for dining and relaxation areas',
            'Add plants in NORTH and EAST corners'
          ],
          'northeast': [
            'NORTHEAST (Ishaan) is most sacred direction',
            'Keep this corner light and open - ideal for pooja',
            'Never place toilets or heavy storage in NORTHEAST'
          ],
          'northwest': [
            'NORTHWEST for guest bedroom and movement',
            'Air element zone - good ventilation needed',
            'Avoid heavy storage in NORTHWEST'
          ],
          'southeast': [
            'SOUTHEAST is fire zone - kitchen ideal here',
            'Electrical appliances work well in SOUTHEAST',
            'Keep fire-related activities in this zone'
          ],
          'southwest': [
            'SOUTHWEST for master bedroom (owner prosperity)',
            'Heaviest construction in SOUTHWEST corner',
            'Store valuables and important documents here'
          ]
        };
        
        let placements = '\n\nVASTHU SHASTRA COMPLIANT LAYOUT:\n';
        placements += corePrinciples.map(p => `• ${p}`).join('\n');
        
        const specificRules = directionSpecific[facingLower] || directionSpecific['east'];
        placements += '\n\nDIRECTION-SPECIFIC (' + facingDir.toUpperCase() + ' FACING):\n';
        placements += specificRules.map(p => `• ${p}`).join('\n');
        
        return placements;
      };
      
      // Always apply Vasthu principles (auto-integrate)
      vasthuInstructions = getAutoVasthuPlacements(facing);
      
      // Add user-specified Vasthu placements if provided
      if (vasthuConfig?.enabled) {
        const vasthuPlacements = floorConfig?.vasthuPlacements || [];
        if (vasthuPlacements.length > 0) {
          const placementDescriptions: Record<string, string> = {
            'pooja_northeast': 'Pooja room in northeast corner',
            'kitchen_southeast': 'Kitchen in southeast corner',
            'master_southwest': 'Master bedroom in southwest corner',
            'living_north': 'Living room in north side',
            'dining_west': 'Dining area in west side',
            'study_east': 'Study in east side',
            'bathroom_northwest': 'Bathroom in northwest corner',
            'stairs_south': 'Staircase in south/southwest'
          };
          vasthuInstructions += '\n\nUSER SPECIFIED VASTHU PREFERENCES: ' + vasthuPlacements.map((p: string) => placementDescriptions[p] || '').filter(Boolean).join(', ') + '.';
        }
        
        // Add entrance position for ground floor
        if (floorIndex === 0 && vasthuConfig.entrancePosition) {
          vasthuInstructions += ` Main entrance positioned at ${vasthuConfig.entrancePosition.toUpperCase()} as per Vasthu.`;
        }
        
        // Add secondary entrance for ground floor
        if (floorIndex === 0 && secondaryEntrance && secondaryEntrance !== 'none') {
          vasthuInstructions += ` Secondary entrance at ${secondaryEntrance.toUpperCase()} side.`;
        }
        
        // Add borewell for ground floor
        if (floorIndex === 0 && vasthuConfig.borewellDirection) {
          vasthuInstructions += ` Borewell location marked in ${vasthuConfig.borewellDirection.toUpperCase()}.`;
        }
      }
      
      // Add lift instructions for multi-floor buildings
      let liftInstructions = '';
      if (hasLift && totalFloors > 1) {
        liftInstructions = ` LIFT/ELEVATOR positioned at ${liftPosition.toUpperCase()} side (opposite to main entrance). Show LIFT with dimensions 6ft x 6ft.`;
      }

      const roomsList = roomsWithDimensions.join(', ');
      const purposeLabel = floorConfig?.purpose ? purposeLabels[floorConfig.purpose] || '' : '';
      const isParking = floorConfig?.purpose === 'parking';
      const entranceDir = entrancePosition.toUpperCase();

      if (isParking) {
        // Parking floor - 3D isometric view
        return `Generate a PHOTOREALISTIC 3D ISOMETRIC floor plan image of a PARKING AREA for a residential building.

STYLE: 3D cutaway/dollhouse view from above at 45-degree angle, like an architectural model with roof removed. Photorealistic materials and textures.

INCLUDE THESE ELEMENTS:
- 4-6 CAR PARKING SPACES with a car visible in one spot
- DRIVEWAY with brick/stone paving
- SECURITY CABIN with small desk inside
- Structural PILLARS with concrete texture
${hasLift && totalFloors > 1 ? `- LIFT/ELEVATOR shaft at ${liftPosition.toUpperCase()} corner` : ''}
${totalFloors > 1 ? '- STAIRCASE with visible steps going up' : ''}

ADD TEXT LABELS ON THE IMAGE:
- "PARKING" with dimensions like "9x18 ft" on each parking space
- "DRIVEWAY" label
- "SECURITY" on the cabin
${hasLift && totalFloors > 1 ? `- "LIFT" label` : ''}
${totalFloors > 1 ? '- "STAIRS" label' : ''}

TITLE TEXT AT TOP: "${floorName.toUpperCase()} - PARKING - ${sqftPerFloor} SQ FT"

Make it look like a real 3D architectural visualization with realistic materials (concrete, brick, stone). Room names and sizes MUST be visible as text labels on the image.`;
      }

      // For ground floor, add entrance hall with optional secondary entrance
      let entranceSection = '';
      if (floorIndex === 0) {
        entranceSection = `\n- MAIN ENTRANCE DOOR at ${entranceDir} side with elegant door design\n- ENTRANCE FOYER/HALL connecting to LIVING ROOM`;
        if (secondaryEntrance && secondaryEntrance !== 'none') {
          entranceSection += `\n- SECONDARY SERVICE ENTRANCE at ${secondaryEntrance.toUpperCase()} side`;
        }
      }

      // Residential floor - 3D isometric photorealistic view with room labels
      const kitchenNote = distribution.hasKitchen 
        ? '- Kitchen with modern cabinets and appliances visible' 
        : '- NO KITCHEN on this floor';
      
      return `Generate a PHOTOREALISTIC 3D ISOMETRIC floor plan image of a ${distribution.bedrooms} BEDROOM residential floor. This should look like a high-end 3D architectural visualization.

CRITICAL LANGUAGE REQUIREMENT: ALL text labels MUST be in ENGLISH ONLY. Do NOT use any other language.

STYLE REQUIREMENTS:
- 3D ISOMETRIC/CUTAWAY view from above at 45-degree angle (dollhouse view with roof removed)
- PHOTOREALISTIC materials: wooden floors, tiled bathrooms, furnished rooms
- Realistic furniture placement inside each room
- Visible wall textures, floor materials, fixtures
- Professional architectural model quality like luxury home floor plans

ROOMS TO INCLUDE WITH ENGLISH LABELS AND DIMENSIONS:
${roomsList.split(', ').map(r => `- ${r.toUpperCase()}`).join('\n')}
${floorIndex === 0 ? `- MAIN ENTRANCE at ${entranceDir} side` : ''}
${hasLift && totalFloors > 1 ? `- LIFT (6x6 ft) at ${liftPosition.toUpperCase()}` : ''}
${distribution.hasStairsUp ? '- STAIRCASE UP with visible steps' : ''}
${distribution.hasStairsDown ? '- STAIRCASE DOWN with visible steps' : ''}

FURNITURE TO INCLUDE:
- Beds with bedding in bedrooms
- Sofas, coffee table, TV unit in living room
${distribution.hasKitchen ? '- Kitchen cabinets, island, appliances' : ''}
${distribution.hasDiningArea ? '- Dining table with chairs' : ''}
- Bathroom fixtures (toilet, sink, shower)
- Wardrobes in bedrooms

MANDATORY TEXT LABELS (ENGLISH ONLY):
Every room MUST have a visible text label with:
1. ROOM NAME in ENGLISH (e.g., "MASTER BEDROOM", "LIVING ROOM", "KITCHEN", "BATHROOM", "BALCONY", "DINING")
2. ROOM SIZE in feet format (e.g., "12x14 ft")

EXACT LABELS TO USE:
- "MASTER BEDROOM (${masterW}x${masterL} ft)"
- "BEDROOM (${bedroomW}x${bedroomL} ft)" for other bedrooms
- "LIVING ROOM (${livingW}x${livingL} ft)"
- "KITCHEN (${kitchenW}x${kitchenL} ft)"
- "DINING (${diningW}x${diningL} ft)"
- "BATHROOM (${bathW}x${bathL} ft)"
- "BALCONY (${balconyW}x${balconyL} ft)"
${floorIndex === 0 ? `- "MAIN ENTRANCE"` : ''}
${distribution.hasStairsUp || distribution.hasStairsDown ? '- "STAIRCASE"' : ''}
${hasLift && totalFloors > 1 ? '- "LIFT"' : ''}

TITLE AT TOP: "${floorName.toUpperCase()} - ${sqftPerFloor} SQ FT - ${bhk} BHK"

${vasthuInstructions}

IMPORTANT: All room names and labels must be written in ENGLISH only. No Hindi, Telugu, or any other language. The labels should be clearly visible white or black text on the floor plan.`;
    };

    console.log(`Generating ${floors} floor plans with Gemini API (3D Isometric Style)...`);

    const floorPlanImages: string[] = [];
    
    for (let i = 0; i < floors; i++) {
      const floorPrompt = generateFloorPrompt(i, floors);
      console.log(`Generating ${floorNames[i]} plan...`);
      console.log(`Prompt preview: ${floorPrompt.substring(0, 300)}...`);

      // Use Gemini 2.0 Flash for image generation (supports image output)
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${geminiApiKey}`;
      
      const response = await fetch(geminiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: floorPrompt }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"]
          }
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Gemini API error for ${floorNames[i]}:`, response.status, errorText);
        
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ 
              error: "AI service rate limited. Please try again in a few minutes.", 
              success: false 
            }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        return new Response(
          JSON.stringify({ 
            error: `Failed to generate ${floorNames[i]} plan: ${response.status}`, 
            success: false 
          }),
          { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const data = await response.json();
      console.log(`Gemini API response for ${floorNames[i]} received`);

      // Extract image from Gemini API response
      let imageUrl = null;
      const candidates = data.candidates || [];
      for (const candidate of candidates) {
        const parts = candidate.content?.parts || [];
        for (const part of parts) {
          if (part.inlineData?.mimeType?.startsWith('image/') && part.inlineData?.data) {
            // Convert base64 to data URL
            imageUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
            break;
          }
        }
        if (imageUrl) break;
      }
      
      if (!imageUrl) {
        console.error(`No image from Gemini API for ${floorNames[i]}:`, JSON.stringify(data).substring(0, 500));
        return new Response(
          JSON.stringify({ 
            error: `No image generated for ${floorNames[i]}. Please try again.`, 
            success: false 
          }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      floorPlanImages.push(imageUrl);
      console.log(`${floorNames[i]} generated successfully`);
      
      // Add delay between requests to avoid rate limiting
      if (i < floors - 1) {
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }

    console.log(`All ${floors} floor plans generated successfully with Gemini API`);

    const { error: updateError } = await supabaseClient
      .from("architect_plans")
      .update({
        ai_generated_file: JSON.stringify({
          floorPlans: floorPlanImages,
          floors: floors,
          floorNames: floorNames.slice(0, floors)
        }),
        payment_status: "completed"
      })
      .eq("id", planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with all floor images");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlans: floorPlanImages,
        floors: floors
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error.message || "An unexpected error occurred", 
        success: false 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
