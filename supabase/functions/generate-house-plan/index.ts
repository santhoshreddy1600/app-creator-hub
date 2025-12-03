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
      
      // Calculate dimensions for rooms based on area
      const plotWidth = width || Math.round(Math.sqrt(sqft * 1.2));
      const plotLength = length || Math.round(sqft / plotWidth);
      
      let roomDetails = `${floorName} Interior Layout (${distribution.bedrooms} bedroom(s) on this floor):\n`;
      
      // Add main entrance only on ground floor
      if (floorIndex === 0) {
        roomDetails += `- MAIN ENTRANCE DOOR on ${facing} side\n`;
      }
      
      if (distribution.hasLivingRoom) {
        const livingSize = Math.round(areaPerFloor * 0.25);
        roomDetails += `- Living Room: ${Math.round(Math.sqrt(livingSize))}' x ${Math.round(Math.sqrt(livingSize))}' (${livingSize} sq ft)\n`;
      }
      if (distribution.hasKitchen) {
        const kitchenSize = Math.round(areaPerFloor * 0.15);
        roomDetails += `- Kitchen: ${Math.round(kitchenSize / 10)}' x 10' (${kitchenSize} sq ft)\n`;
        const diningSize = Math.round(areaPerFloor * 0.1);
        roomDetails += `- Dining Area: ${Math.round(diningSize / 8)}' x 8' (${diningSize} sq ft)\n`;
      }
      
      if (distribution.bedrooms > 0) {
        const bedroomSize = Math.round((areaPerFloor * 0.35) / distribution.bedrooms);
        for (let b = 0; b < distribution.bedrooms; b++) {
          const bedroomName = floorIndex === 0 && totalFloors > 1 ? "Guest Bedroom" : 
                             floorIndex === 1 && b === 0 ? "Master Bedroom" : `Bedroom ${b + 1}`;
          roomDetails += `- ${bedroomName}: ${Math.round(bedroomSize / 12)}' x 12' (${bedroomSize} sq ft)\n`;
        }
      }
      
      for (let bath = 0; bath < distribution.bathrooms; bath++) {
        roomDetails += `- Bathroom ${bath + 1}: 8' x 5' (40 sq ft)\n`;
      }
      
      if (distribution.hasStairsUp) {
        roomDetails += `- Staircase UP: 10' x 4' with arrow pointing UP ↑\n`;
      }
      if (distribution.hasStairsDown) {
        roomDetails += `- Staircase DOWN: 10' x 4' with arrow pointing DOWN ↓\n`;
      }
      
      if (floorIndex > 0) {
        roomDetails += `- Balcony: 10' x 6'\n`;
      }
      
      return `PROFESSIONAL ARCHITECTURAL HAND-DRAWN FLOOR PLAN - PENCIL SKETCH STYLE

Create a professional architect's HAND-DRAWN PENCIL SKETCH floor plan for "${floorName}" of a ${bhk} BHK house.

ARTISTIC STYLE REQUIREMENTS:
- Professional architect's hand-drawn pencil sketch on white/cream drafting paper
- Fine pencil line work with varying line weights (thicker for walls, thinner for details)
- Precise geometric shapes drawn with architectural precision
- Light pencil hatching and cross-hatching for texture differentiation
- Clean architectural lettering in pencil for all labels
- Subtle pencil shading to indicate depth and wall thickness
- Professional drafting quality with ruler-straight walls
- Compass-drawn arcs for door swings
- Technical yet artistic hand-drawn aesthetic

PLOT DIMENSIONS:
- Total Plot: ${plotWidth}' × ${plotLength}' (${sqft} sq ft total)
- This Floor Area: ${areaPerFloor} sq ft
- Facing: ${facing.toUpperCase()}

ROOMS WITH EXACT DIMENSIONS (label each room with dimensions):
${roomDetails}

MANDATORY DIMENSION ANNOTATIONS:
- Write dimensions in feet with ' symbol (e.g., 12' x 10')
- Add dimension lines with arrows at ends
- Include room names in architectural lettering
- Mark wall thickness as 9" (shown in scale)
- Show door widths (3' for bedrooms, 2'6" for bathrooms)
- Show window widths (4' to 6')

ARCHITECTURAL ELEMENTS TO INCLUDE:
- Wall thickness clearly visible (double lines for walls)
- Door swings shown with quarter-circle arcs
- Window symbols on exterior walls
- Furniture outlines in light pencil (beds, sofas, dining table, kitchen counter)
- North arrow indicator
- Scale bar (1:100 or similar)
- Title block with "${floorName}" label
${floorIndex === 0 ? `- Main entrance clearly marked with "ENTRANCE" on ${facing} side` : ''}
${distribution.hasStairsUp ? '- Staircase with "UP" arrow and step lines' : ''}
${distribution.hasStairsDown ? '- Staircase with "DN" arrow and step lines' : ''}

VASTU CONSIDERATIONS:
- ${facing.toUpperCase()} facing main entrance
- Kitchen positioned appropriately for Vastu compliance
- Master bedroom in optimal Vastu location

OUTPUT: A beautiful, professional architect's pencil sketch floor plan that looks hand-drawn by an expert architect with precise dimensions marked on every room.`;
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
          negative_prompt: "3D render, 3D rendering, photorealistic, colored, digital art, computer generated, CGI, exterior view, building facade, house front, outside view, street view, cars, landscaping, trees, perspective view, isometric, blurry, low quality, distorted, multiple floors in one image, realistic photo, watercolor, oil painting, cartoon, anime, vibrant colors, neon, gradient backgrounds",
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
