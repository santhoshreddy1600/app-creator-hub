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
        roomDetails += `- STAIRCASE going UP to next floor (clearly marked with "UP ↑" arrow)\n`;
      }
      if (distribution.hasStairsDown) {
        roomDetails += `- STAIRCASE coming DOWN from previous floor (clearly marked with "DOWN ↓" arrow)\n`;
      }
      
      if (floorIndex > 0) {
        roomDetails += `- Balcony or Terrace area\n`;
      }
      
      return `Create a professional 2D architectural floor plan for "${floorName}" of a ${bhk} BHK ${totalFloors > 1 ? `${totalFloors}-STORY DUPLEX` : ''} residential house.

BEDROOM DISTRIBUTION: ${totalBedroomsInfo}
THIS FLOOR HAS EXACTLY ${distribution.bedrooms} BEDROOM(S).

${dimensionDetails}
This floor area: approximately ${areaPerFloor} sq ft.
House facing: ${facing}

ROOM LAYOUT FOR THIS FLOOR:
${roomDetails}

CRITICAL DESIGN REQUIREMENTS:
1. ${distribution.hasKitchen ? `This floor has THE ONLY KITCHEN in the entire ${bhk} BHK house` : `*** NO KITCHEN ON THIS FLOOR *** Kitchen exists ONLY on Ground Floor`}
2. EXACTLY ${distribution.bedrooms} bedroom(s) on this floor - no more, no less
3. ${distribution.hasStairsUp || distribution.hasStairsDown ? 'STAIRCASE MUST be clearly visible with directional arrows connecting floors' : 'Single floor - no stairs'}
4. Clear room labels in ENGLISH for every room
5. Wall thickness shown (8-12 inches)
6. Door openings with swing direction
7. Window placements marked

VASTU COMPLIANCE for ${facing} facing:
- ${floorIndex === 0 ? 'Main entrance on ' + facing + ' side' : 'Staircase in South, West, or Southwest'}
- ${distribution.hasKitchen ? 'Kitchen in Southeast corner (Agni element)' : ''}
- ${distribution.bedrooms > 0 && floorIndex > 0 ? 'Master Bedroom in Southwest' : ''}
- Bathrooms in Northwest or Southeast

VISUAL STYLE:
- Professional architectural blueprint style
- Black lines on white background
- Top-down view only
- Clean, readable room labels showing "${distribution.bedrooms} Bedroom(s)"
- Floor name "${floorName.toUpperCase()}" clearly written at the top
- Compass rose showing N, E, S, W directions
- Scale notation (1:100)
${distribution.hasStairsUp ? '- "STAIRS UP ↑" label near staircase' : ''}
${distribution.hasStairsDown ? '- "STAIRS DOWN ↓" label near staircase' : ''}

Generate ONLY the ${floorName} interior layout with EXACTLY ${distribution.bedrooms} bedroom(s). Professional architectural drawing style.`;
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
          negative_prompt: "blurry, low quality, distorted, multiple floors in one image",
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
