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
    const { planId, sqft, bhk, facing, width, length, floors } = await req.json();
    
    // Validate inputs
    if (!planId || typeof planId !== 'string') {
      return new Response(
        JSON.stringify({ error: "Invalid plan ID", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!sqft || typeof sqft !== 'number' || sqft < 100 || sqft > 10000) {
      return new Response(
        JSON.stringify({ error: "Square feet must be between 100 and 10,000", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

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
    
    const apiKey = Deno.env.get("FREEPIK_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Freepik API key not configured", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Build dimension details
    const dimensionDetails = width && length 
      ? `Plot dimensions: ${width} feet × ${length} feet (${sqft} sq ft total).` 
      : `Total area: ${sqft} square feet.`;
    
    // Calculate area per floor
    const areaPerFloor = Math.round(sqft / floors);
    
    // Define floor names
    const floorNames = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
    
    // Calculate bedroom distribution across all floors
    const calculateBedroomDistribution = (totalBhk: number, totalFloors: number) => {
      const distribution: number[] = [];
      
      if (totalFloors === 1) {
        distribution.push(totalBhk);
        return distribution;
      }
      
      // For multi-floor: Ground floor gets 0-1 bedroom (guest), rest distributed on upper floors
      const groundFloorBedrooms = totalBhk >= 4 ? 1 : 0;
      distribution.push(groundFloorBedrooms);
      
      const remainingBedrooms = totalBhk - groundFloorBedrooms;
      const upperFloors = totalFloors - 1;
      const basePerFloor = Math.floor(remainingBedrooms / upperFloors);
      const extraBedrooms = remainingBedrooms % upperFloors;
      
      for (let i = 0; i < upperFloors; i++) {
        // Distribute extra bedrooms to lower upper floors first
        const bedroomsForFloor = basePerFloor + (i < extraBedrooms ? 1 : 0);
        distribution.push(Math.max(1, bedroomsForFloor));
      }
      
      return distribution;
    };
    
    const bedroomDistribution = calculateBedroomDistribution(bhk, floors);
    console.log(`BHK Distribution across ${floors} floors:`, bedroomDistribution);

    // Define room distribution based on BHK and floors (duplex style)
    const getRoomDistribution = (totalBhk: number, totalFloors: number, floorIndex: number) => {
      const bedroomsForThisFloor = bedroomDistribution[floorIndex];
      
      if (totalFloors === 1) {
        return {
          bedrooms: totalBhk,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: false,
          hasStairsDown: false,
          bathrooms: Math.ceil(totalBhk / 2) + 1
        };
      }
      
      // Ground floor: Kitchen, Living, Dining + optional guest bedroom
      if (floorIndex === 0) {
        return {
          bedrooms: bedroomsForThisFloor,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: true,
          hasStairsDown: false,
          bathrooms: bedroomsForThisFloor > 0 ? 2 : 1
        };
      }
      
      // Upper floors: Only bedrooms and bathrooms (NO KITCHEN)
      return {
        bedrooms: bedroomsForThisFloor,
        hasKitchen: false,
        hasLivingRoom: floorIndex === 1, // First floor may have a family room
        hasDiningArea: false,
        hasStairsUp: floorIndex < totalFloors - 1,
        hasStairsDown: true,
        bathrooms: Math.max(1, Math.ceil(bedroomsForThisFloor / 2))
      };
    };

    const generateFloorPrompt = (floorIndex: number, totalFloors: number) => {
      const floorName = floorNames[floorIndex];
      const distribution = getRoomDistribution(bhk, totalFloors, floorIndex);
      
      // Calculate total bedrooms info for context
      const totalBedroomsInfo = `Total ${bhk} BHK house with bedrooms distributed as: ${bedroomDistribution.map((b, i) => `${floorNames[i]}: ${b}`).join(', ')}`;
      
      let roomDetails = `${floorName} Interior Layout (${distribution.bedrooms} bedroom(s) on this floor):\n`;
      
      // Add main entrance only on ground floor
      if (floorIndex === 0) {
        roomDetails += `- MAIN ENTRANCE / ENTRY DOOR (clearly marked on ${facing} side of house)\n`;
      }
      
      if (distribution.hasLivingRoom) {
        roomDetails += `- Living Room (main gathering space)\n`;
      }
      if (distribution.hasKitchen) {
        roomDetails += `- Kitchen with Dining Area (THE ONLY KITCHEN in the entire ${bhk} BHK house - NO kitchen on other floors)\n`;
      } else {
        roomDetails += `- *** ABSOLUTELY NO KITCHEN ON THIS FLOOR - Kitchen is ONLY on Ground Floor ***\n`;
      }
      
      if (distribution.bedrooms > 0) {
        if (floorIndex === 0 && totalFloors > 1 && distribution.bedrooms > 0) {
          roomDetails += `- ${distribution.bedrooms} Guest Bedroom(s) with attached bathroom\n`;
        } else if (floorIndex === 1 && totalFloors > 1) {
          roomDetails += `- Master Bedroom with attached bathroom and walk-in closet\n`;
          if (distribution.bedrooms > 1) {
            roomDetails += `- ${distribution.bedrooms - 1} additional Bedroom(s) with bathrooms\n`;
          }
        } else if (distribution.bedrooms > 0) {
          roomDetails += `- ${distribution.bedrooms} Bedroom(s) with attached bathrooms\n`;
        }
      }
      
      roomDetails += `- ${distribution.bathrooms} Bathroom(s)\n`;
      
      if (distribution.hasStairsUp) {
        roomDetails += `- STAIRCASE going UP to next floor (clearly visible with "UP ↑" arrow and connecting to floor above)\n`;
      }
      if (distribution.hasStairsDown) {
        roomDetails += `- STAIRCASE coming DOWN from floor below (clearly visible with "DOWN ↓" arrow and connecting to floor below)\n`;
      }
      
      if (floorIndex > 0) {
        roomDetails += `- Balcony or Terrace area\n`;
      }
      
      return `PROFESSIONAL ARCHITECTURAL FLOOR PLAN - TOP DOWN VIEW ONLY - NO EXTERIOR - NO 3D

*** THIS MUST BE A CLEAN PROFESSIONAL ARCHITECTURAL FLOOR PLAN SHOWING INTERIOR ROOM LAYOUT FROM ABOVE ***
*** DO NOT GENERATE: Exterior views, 3D renders, building facades, house fronts, photorealistic renderings, sketches ***

Create a professional architectural FLOOR PLAN for "${floorName}" showing rooms from TOP-DOWN bird's eye view.

TYPE: Professional architectural floor plan / technical drawing
VIEW: Top-down / bird's eye view looking straight down at the floor
STYLE: Clean architectural drawing with precise black lines on white background, technical blueprint style, professional architectural standards

${dimensionDetails}
Floor area: ${areaPerFloor} sq ft.

ROOMS TO SHOW ON THIS FLOOR (interior layout):
${roomDetails}

ARCHITECTURAL DRAWING REQUIREMENTS:
- Top-down architectural floor plan ONLY (looking down at floor from ceiling)
- Show interior walls with precise black lines and wall thickness visible
- Label each room clearly with typed architectural text: ${distribution.bedrooms > 0 ? `${distribution.bedrooms} Bedroom(s) with dimensions, ` : ''}${distribution.hasKitchen ? 'Kitchen with dimensions, ' : ''}${distribution.hasLivingRoom ? 'Living Room with dimensions, ' : ''}${distribution.bathrooms} Bathroom(s)
${floorIndex === 0 ? `- Show MAIN ENTRANCE DOOR on ${facing} side with door symbol and "ENTRANCE" label` : ''}
- Show door locations with swing arcs (standard architectural notation)
- Show window positions on exterior walls with architectural symbols
- Include furniture layout with simple line-drawn furniture outlines
${distribution.hasStairsUp ? '- Show staircase going UP with arrow ↑ and label "TO UPPER FLOOR"' : ''}
${distribution.hasStairsDown ? '- Show staircase coming DOWN with arrow ↓ and label "FROM LOWER FLOOR"' : ''}
- Use professional architectural drawing style with accurate proportions
- Clean black lines on white background, technical and precise
- Include room dimensions in feet where possible

MUST NOT INCLUDE:
- NO exterior building view
- NO 3D perspective or 3D rendering
- NO photorealistic rendering
- NO sketchy or hand-drawn artistic style
- NO facade or front elevation
- NO outside landscaping
- NO cars or streets

This is a professional architectural floor plan drawing showing ONLY the interior room arrangement from above.`;
    };

    console.log(`Generating ${floors} separate floor plans with Freepik...`);

    const floorPlanImages: string[] = [];
    
    for (let i = 0; i < floors; i++) {
      const floorPrompt = generateFloorPrompt(i, floors);
      console.log(`Generating ${floorNames[i]} plan...`);

      const response = await fetch("https://api.freepik.com/v1/ai/text-to-image", {
        method: "POST",
        headers: {
          "x-freepik-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt: floorPrompt,
          negative_prompt: "exterior view, building facade, 3D render, 3D rendering, photorealistic, house front, outside view, street view, cars, landscaping, trees, perspective view, isometric, blurry, low quality, distorted, multiple floors in one image, realistic photo, sketch, hand-drawn, artistic, watercolor, colored, shaded",
          styling: {
            style: "photo"
          },
          image: {
            size: "square_1_1"
          }
        })
      });

      const data = await response.json();

      if (!response.ok) {
        console.error(`Freepik error for ${floorNames[i]}:`, data);
        
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ 
              error: "Freepik AI service at capacity. Try again in a few minutes.", 
              success: false 
            }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        return new Response(
          JSON.stringify({ 
            error: data.message || `Failed to generate ${floorNames[i]} plan with Freepik.`, 
            success: false 
          }),
          { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (!data.data?.[0]?.base64) {
        console.error(`No image from Freepik for ${floorNames[i]}:`, data);
        return new Response(
          JSON.stringify({ 
            error: `Invalid response from Freepik for ${floorNames[i]}`, 
            success: false 
          }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const imageUrl = `data:image/png;base64,${data.data[0].base64}`;
      floorPlanImages.push(imageUrl);
      console.log(`${floorNames[i]} generated successfully`);
    }

    console.log(`All ${floors} floor plans generated successfully with Freepik`);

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
