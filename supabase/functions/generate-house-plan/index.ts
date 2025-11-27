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
    
    // Define room requirements based on BHK and floors
    const getFloorWiseLayout = (bhk: number, floors: number) => {
      if (floors === 1) {
        const layouts: Record<number, string> = {
          1: "Ground Floor: 1 master bedroom with attached bathroom, 1 living room, 1 kitchen with dining area",
          2: "Ground Floor: 1 master bedroom with attached bathroom, 1 guest bedroom, 1 common bathroom, 1 living room, 1 kitchen with dining area",
          3: "Ground Floor: 1 master bedroom with attached bathroom, 2 bedrooms, 2 bathrooms, 1 living room, 1 kitchen with dining area, balcony",
          4: "Ground Floor: 1 master bedroom with attached bathroom, 3 bedrooms, 3 bathrooms, 1 large living room, 1 kitchen with dining area, balconies",
          5: "Ground Floor: 1 master suite with attached bathroom and walk-in closet, 4 bedrooms, 4 bathrooms, 1 large living room, 1 family room, 1 kitchen with breakfast area, 1 formal dining room, balconies, pooja room"
        };
        return layouts[bhk] || `Ground Floor: ${bhk} bedrooms with proportional bathrooms, living areas, kitchen, and dining space`;
      }
      
      // Multi-floor layouts - duplex style
      const bedroomsPerFloor = Math.ceil(bhk / floors);
      const groundFloorBedrooms = Math.min(1, bhk); // Usually 1 bedroom or guest room on ground floor
      const upperFloorBedrooms = bhk - groundFloorBedrooms;
      
      let layout = `
GROUND FLOOR (Common Areas + ${groundFloorBedrooms > 0 ? '1 Guest Bedroom' : 'No Bedroom'}):
- Living Room (main gathering space)
- Kitchen with Dining Area (ONLY kitchen in the house)
- 1 Common Bathroom
${groundFloorBedrooms > 0 ? '- 1 Guest Bedroom' : ''}
- Staircase leading to upper floors (clearly marked with arrow)
- Main entrance facing ${facing}`;

      if (floors >= 2) {
        const firstFloorBedrooms = Math.min(Math.ceil(upperFloorBedrooms / (floors - 1)), upperFloorBedrooms);
        layout += `

FIRST FLOOR (Bedroom Level):
- ${firstFloorBedrooms} Bedroom(s) ${firstFloorBedrooms > 0 ? '(including Master Bedroom with attached bathroom)' : ''}
- ${Math.ceil(firstFloorBedrooms / 2)} Bathroom(s)
- Staircase connection from Ground Floor (marked)
${floors > 2 ? '- Staircase leading to upper floor' : ''}
- Balcony`;
      }

      if (floors >= 3) {
        const remainingBedrooms = upperFloorBedrooms - Math.ceil(upperFloorBedrooms / (floors - 1));
        const secondFloorBedrooms = Math.min(Math.ceil(remainingBedrooms / (floors - 2)), remainingBedrooms);
        layout += `

SECOND FLOOR (Bedroom Level):
- ${secondFloorBedrooms > 0 ? secondFloorBedrooms : 1} Bedroom(s)
- ${Math.max(1, Math.ceil(secondFloorBedrooms / 2))} Bathroom(s)
- Staircase connection from First Floor (marked)
${floors > 3 ? '- Staircase leading to upper floor' : ''}
- Balcony or Terrace`;
      }

      if (floors >= 4) {
        layout += `

THIRD FLOOR (Additional Space):
- 1-2 Bedroom(s) or Study Room
- 1 Bathroom
- Staircase connection from Second Floor (marked)
${floors > 4 ? '- Staircase leading to terrace' : ''}
- Open Terrace area`;
      }

      if (floors >= 5) {
        layout += `

FOURTH FLOOR (Top Level):
- Open Terrace / Roof Garden
- Utility Room or Servant Quarter
- 1 Bathroom
- Staircase connection from Third Floor (marked)`;
      }

      return layout;
    };

    const floorInfo = floors > 1 
      ? `This is a ${floors}-story DUPLEX/MULTI-STORY building. Generate ${floors} SEPARATE floor plan images arranged VERTICALLY, one below the other, clearly showing each floor. Each floor must be clearly labeled ("GROUND FLOOR", "FIRST FLOOR", "SECOND FLOOR", etc.). Show STAIRCASE positions on each floor connecting to the floor above/below with directional arrows.` 
      : "This is a single-story building with all rooms on one level.";

    const prompt = `Create ${floors} SEPARATE professional architectural floor plans for a ${bhk} BHK ${floors > 1 ? 'DUPLEX/MULTI-STORY' : ''} residential house, ${facing} facing. ${dimensionDetails}

${floorInfo}

CRITICAL REQUIREMENTS:
1. ONLY ONE KITCHEN in the entire house (on Ground Floor)
2. Bedrooms DISTRIBUTED across floors (not all on one floor)
3. STAIRCASE clearly shown on each floor with UP/DOWN arrows
4. Each floor plan must be SEPARATE and CLEARLY LABELED

FLOOR-WISE ROOM DISTRIBUTION:
${getFloorWiseLayout(bhk, floors)}

VASTU SHASTRA COMPLIANCE (mandatory):
- Main entrance: ${facing} facing with proper placement based on Vastu
- Living Room: North or East zones for prosperity
- Kitchen: Southeast corner (Agni/fire element) - GROUND FLOOR ONLY
- Master Bedroom: Southwest corner (stability and strength) - preferably First Floor
- Other Bedrooms: West, South, or Northwest - distributed on upper floors
- Bathrooms: Northwest or Southeast (never Northeast)
- Pooja/Prayer Room: Northeast corner (Ishan corner, most sacred)
- Staircase: South, West, or Southwest (never Northeast)

ARCHITECTURAL DETAILS FOR EACH FLOOR:
- Clear room labels for each space
- Wall thickness shown (8-12 inches)
- Door openings with swing direction arrows
- Window placements marked
- STAIRCASE position clearly marked with UP/DOWN arrows
- Furniture layout suggestions
- Compass rose showing all 8 directions (N, NE, E, SE, S, SW, W, NW)
- Dimension lines with measurements
- Scale notation (e.g., 1:100)
- Floor label (GROUND FLOOR, FIRST FLOOR, etc.)

STYLE: Professional architectural blueprint, black lines on white background, technical drawing style, top-down view, clean labels, ${floors} separate floor plans arranged vertically, total area ${sqft} sq ft distributed across ${floors} floors.`;

    console.log("Generating floor plan with Freepik...");

    const freepikRes = await fetch(
      "https://api.freepik.com/v1/ai/text-to-image",
      {
        method: "POST",
        headers: {
          "x-freepik-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt: prompt,
          negative_prompt: "blurry, low quality, distorted",
          styling: {
            style: "photo"
          },
          image: {
            size: "square_1_1"
          }
        })
      }
    );

    const data = await freepikRes.json();

    if (!freepikRes.ok) {
      console.error("Freepik error:", data);
      
      if (freepikRes.status === 429) {
        return new Response(
          JSON.stringify({ error: "AI service at capacity. Try again in a few minutes.", success: false }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      return new Response(
        JSON.stringify({ 
          error: data.message || "Failed to generate floor plan. Please check your Freepik API key.", 
          success: false 
        }),
        { status: freepikRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!data.data?.[0]?.base64) {
      return new Response(
        JSON.stringify({ error: "Invalid response from Freepik", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const floorPlanImage = `data:image/png;base64,${data.data[0].base64}`;
    console.log("Floor plan generated successfully");

    // Update database with the generated image
    const { error: updateError } = await supabaseClient
      .from("architect_plans")
      .update({
        ai_generated_file: JSON.stringify({
          floorPlan: floorPlanImage
        }),
        payment_status: "completed"
      })
      .eq("id", planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with image");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlan: floorPlanImage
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
