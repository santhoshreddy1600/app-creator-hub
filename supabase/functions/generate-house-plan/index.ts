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
    
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Lovable API key not configured", success: false }),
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
    
    // Define room distribution based on BHK and floors (duplex style)
    const getRoomDistribution = (bhk: number, floors: number, floorIndex: number) => {
      const totalBedrooms = bhk;
      
      if (floors === 1) {
        return {
          bedrooms: totalBedrooms,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: false,
          hasStairsDown: false,
          bathrooms: Math.ceil(totalBedrooms / 2) + 1
        };
      }
      
      if (floorIndex === 0) {
        const groundFloorBedrooms = totalBedrooms >= 3 ? 1 : 0;
        return {
          bedrooms: groundFloorBedrooms,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: true,
          hasStairsDown: false,
          bathrooms: groundFloorBedrooms > 0 ? 2 : 1
        };
      }
      
      const remainingBedrooms = totalBedrooms - (totalBedrooms >= 3 ? 1 : 0);
      const upperFloors = floors - 1;
      const bedroomsPerUpperFloor = Math.ceil(remainingBedrooms / upperFloors);
      const bedroomsForThisFloor = Math.min(
        bedroomsPerUpperFloor,
        remainingBedrooms - (bedroomsPerUpperFloor * (floorIndex - 1))
      );
      
      return {
        bedrooms: Math.max(1, bedroomsForThisFloor),
        hasKitchen: false,
        hasLivingRoom: false,
        hasDiningArea: false,
        hasStairsUp: floorIndex < floors - 1,
        hasStairsDown: true,
        bathrooms: Math.max(1, Math.ceil(bedroomsForThisFloor / 2))
      };
    };

    const generateFloorPrompt = (floorIndex: number, totalFloors: number) => {
      const floorName = floorNames[floorIndex];
      const distribution = getRoomDistribution(bhk, totalFloors, floorIndex);
      
      let roomDetails = `${floorName} Interior Layout:\n`;
      
      if (distribution.hasLivingRoom) {
        roomDetails += `- Living Room (main gathering space)\n`;
      }
      if (distribution.hasKitchen) {
        roomDetails += `- Kitchen with Dining Area (THE ONLY KITCHEN in the entire house)\n`;
      }
      if (distribution.bedrooms > 0) {
        if (floorIndex === 0 && totalFloors > 1) {
          roomDetails += `- ${distribution.bedrooms} Guest Bedroom\n`;
        } else if (floorIndex === 1 && totalFloors > 1) {
          roomDetails += `- Master Bedroom with attached bathroom and walk-in closet\n`;
          if (distribution.bedrooms > 1) {
            roomDetails += `- ${distribution.bedrooms - 1} additional Bedroom(s)\n`;
          }
        } else {
          roomDetails += `- ${distribution.bedrooms} Bedroom(s)\n`;
        }
      }
      roomDetails += `- ${distribution.bathrooms} Bathroom(s)\n`;
      
      if (distribution.hasStairsUp) {
        roomDetails += `- STAIRCASE going UP (clearly marked with "UP ↑" arrow)\n`;
      }
      if (distribution.hasStairsDown) {
        roomDetails += `- STAIRCASE coming from DOWN (clearly marked with "DOWN ↓" arrow)\n`;
      }
      
      if (floorIndex > 0) {
        roomDetails += `- Balcony or Terrace area\n`;
      }
      
      return `Create a professional 2D architectural floor plan for "${floorName}" of a ${bhk} BHK ${totalFloors > 1 ? 'DUPLEX' : ''} residential house.

${dimensionDetails}
This floor area: approximately ${areaPerFloor} sq ft.
House facing: ${facing}

ROOM LAYOUT FOR THIS FLOOR:
${roomDetails}

CRITICAL DESIGN REQUIREMENTS:
1. ${distribution.hasKitchen ? 'This floor has THE ONLY KITCHEN in the house' : 'NO KITCHEN on this floor'}
2. ${distribution.hasStairsUp || distribution.hasStairsDown ? 'STAIRCASE MUST be clearly visible with directional arrows' : 'Single floor - no stairs'}
3. Clear room labels in ENGLISH for every room
4. Wall thickness shown (8-12 inches)
5. Door openings with swing direction
6. Window placements marked

VASTU COMPLIANCE for ${facing} facing:
- ${floorIndex === 0 ? 'Main entrance on ' + facing + ' side' : 'Staircase in South, West, or Southwest'}
- ${distribution.hasKitchen ? 'Kitchen in Southeast corner (Agni element)' : ''}
- ${distribution.bedrooms > 0 && floorIndex > 0 ? 'Master Bedroom in Southwest' : ''}
- Bathrooms in Northwest or Southeast

VISUAL STYLE:
- Professional architectural blueprint style
- Black lines on white background
- Top-down view only
- Clean, readable room labels
- Floor name "${floorName.toUpperCase()}" clearly written at the top
- Compass rose showing N, E, S, W directions
- Scale notation (1:100)
${distribution.hasStairsUp ? '- "STAIRS UP ↑" label near staircase' : ''}
${distribution.hasStairsDown ? '- "STAIRS DOWN ↓" label near staircase' : ''}

Generate ONLY the ${floorName} interior layout. Ultra high resolution architectural drawing.`;
    };

    console.log(`Generating ${floors} separate floor plans...`);

    const floorPlanImages: string[] = [];
    
    for (let i = 0; i < floors; i++) {
      const floorPrompt = generateFloorPrompt(i, floors);
      console.log(`Generating ${floorNames[i]} plan...`);

      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-image-preview",
          messages: [{ role: "user", content: floorPrompt }],
          modalities: ["image", "text"]
        })
      });

      const data = await response.json();

      if (!response.ok) {
        console.error(`Error generating ${floorNames[i]}:`, data);
        
        // Handle payment/credit issues
        if (response.status === 402 || data.type === "payment_required") {
          return new Response(
            JSON.stringify({ 
              error: "AI service requires additional credits. Please contact support or add credits to your Lovable workspace to continue generating floor plans.",
              success: false,
              errorType: "payment_required"
            }),
            { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        throw new Error(data.error?.message || `Failed to generate ${floorNames[i]} plan`);
      }

      const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      
      if (!imageUrl) {
        console.error(`No image generated for ${floorNames[i]}:`, data);
        throw new Error(`No image generated for ${floorNames[i]}`);
      }

      floorPlanImages.push(imageUrl);
      console.log(`${floorNames[i]} generated successfully`);
    }

    console.log(`All ${floors} floor plans generated successfully`);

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
